import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Deterministic hash → seed for synthetic data
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

// Synthetic but deterministic NDVI-like value (0.05 - 0.92)
// Uses day-of-year to create seasonal variation
function syntheticIndex(farmId: string, indexType: string, dateStr: string): number {
  const seed = hashString(farmId + '|' + indexType);
  const d = new Date(dateStr);
  const dayOfYear = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000);
  const seasonal = Math.sin((dayOfYear / 365) * Math.PI * 2) * 0.15;
  const base = (seed % 1000) / 1000 * 0.5 + 0.25;
  const noise = ((seed >> 8) % 100) / 1000;
  return Math.max(0.05, Math.min(0.92, base + seasonal + noise));
}

function distribution(mean: number) {
  // Rough pixel distribution: how % of pixels fall in each band given mean
  const healthy  = Math.max(0, Math.min(100, (mean - 0.55) * 250));
  const bare     = Math.max(0, Math.min(100 - healthy, (0.15 - mean) * 300));
  const stressed = Math.max(0, Math.min(100 - healthy - bare, (0.30 - mean) * 150));
  const moderate = Math.max(0, 100 - healthy - bare - stressed);
  return { healthy, moderate, stressed, bare };
}

interface Reading {
  mean: number;
  min: number;
  max: number;
  stdev: number;
  dist: { healthy: number; moderate: number; stressed: number; bare: number };
}

function computeSyntheticReading(farmId: string, indexType: string, dateStr: string): Reading {
  const mean = syntheticIndex(farmId, indexType, dateStr);
  const seed = hashString(farmId + '|' + indexType + '|' + dateStr);
  const spread = 0.1 + (seed % 100) / 500;
  return {
    mean,
    min: Math.max(0, mean - spread),
    max: Math.min(1, mean + spread),
    stdev: spread / 2,
    dist: distribution(mean),
  };
}

// Real Copernicus integration — only called if credentials present
async function computeRealReading(
  polygon: any,
  indexType: string,
  dateStr: string,
  clientId: string,
  clientSecret: string,
): Promise<Reading | null> {
  try {
    // Get OAuth token
    const tokenRes = await fetch(
      "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }),
      },
    );
    if (!tokenRes.ok) return null;
    const tokenJson = await tokenRes.json();
    const token = tokenJson.access_token;
    if (!token) return null;

    // Build Statistical API request
    const evalScript = indexType === 'NDVI'
      ? "return [(B08-B04)/(B08+B04)];"
      : indexType === 'NDMI'
      ? "return [(B08-B11)/(B08+B11)];"
      : indexType === 'NDWI'
      ? "return [(B03-B08)/(B03+B08)];"
      : "return [1.5*((B08-B04)/(B08+B04+0.5))];";

    const body = {
      input: {
        bounds: { geometry: polygon },
        data: [{
          type: "sentinel-2-l2a",
          dataFilter: {
            timeRange: { from: dateStr + "T00:00:00Z", to: dateStr + "T23:59:59Z" },
            maxCloudCoverage: 30,
          },
        }],
      },
      aggregation: {
        timeRange: { from: dateStr + "T00:00:00Z", to: dateStr + "T23:59:59Z" },
        aggregationInterval: { of: "P1D" },
        evalscript: evalScript,
        resx: 10,
        resy: 10,
      },
      calculations: {
        default: { statistics: { default: { percentiles: { k: [10, 25, 50, 75, 90] } } } },
      },
    };

    const statRes = await fetch(
      "https://sh.dataspace.copernicus.eu/api/v1/statistics",
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + token,
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    if (!statRes.ok) return null;
    const statJson = await statRes.json();
    const interval = statJson?.data?.[0]?.outputs?.default?.bands?.B0?.stats;
    if (!interval) return null;

    const mean = interval.mean ?? 0;
    const stdev = interval.stDev ?? 0;
    const p10 = interval.percentiles?.["10"] ?? mean - stdev;
    const p90 = interval.percentiles?.["90"] ?? mean + stdev;

    return {
      mean,
      min: p10,
      max: p90,
      stdev,
      dist: distribution(mean),
    };
  } catch {
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("not authenticated");

    const body = await req.json();
    const { farm_id, index_type = "NDVI", days_back = 30 } = body;
    if (!farm_id) throw new Error("farm_id required");
    if (!["NDVI", "NDMI", "NDWI", "SAVI"].includes(index_type)) {
      throw new Error("invalid index_type");
    }

    // Authorize: farmer, their agent, or admin/ministry
    const { data: farm } = await admin
      .from("farmer_registry")
      .select("user_id, registered_by_agent, farm_polygon_geojson")
      .eq("user_id", farm_id)
      .maybeSingle();
    if (!farm) throw new Error("farm not found");

    const authorized =
      user.id === farm.user_id ||
      user.id === farm.registered_by_agent;
    if (!authorized) {
      const [{ data: adminFlag }, { data: ministryFlag }] = await Promise.all([
        supabase.rpc("is_admin"),
        supabase.rpc("is_ministry"),
      ]);
      if (!adminFlag && !ministryFlag) throw new Error("not authorized");
    }

    // Determine date range
    const today = new Date();
    const dates: string[] = [];
    for (let i = 0; i < days_back; i += 5) {
      const d = new Date(today.getTime() - i * 86400000);
      dates.push(d.toISOString().slice(0, 10));
    }

    const polygon = farm.farm_polygon_geojson;
    const clientId = Deno.env.get("COPERNICUS_CLIENT_ID");
    const clientSecret = Deno.env.get("COPERNICUS_CLIENT_SECRET");
    const useReal = !!(clientId && clientSecret && polygon);

    const rows: any[] = [];
    for (const dateStr of dates) {
      // Cache check
      const { data: existing } = await admin
        .from("farm_satellite_readings")
        .select("mean_value, min_value, max_value, stdev, healthy_pct, moderate_pct, stressed_pct, bare_pct")
        .eq("farm_id", farm_id)
        .eq("index_type", index_type)
        .eq("reading_date", dateStr)
        .maybeSingle();

      if (existing) {
        rows.push({ ...existing, reading_date: dateStr });
        continue;
      }

      let reading: Reading | null = null;
      let source = "synthetic";

      if (useReal) {
        reading = await computeRealReading(polygon, index_type, dateStr, clientId!, clientSecret!);
        if (reading) source = "copernicus";
      }
      if (!reading) {
        reading = computeSyntheticReading(farm_id, index_type, dateStr);
      }

      await admin.from("farm_satellite_readings").upsert({
        farm_id,
        index_type,
        reading_date: dateStr,
        mean_value: reading.mean,
        min_value: reading.min,
        max_value: reading.max,
        stdev: reading.stdev,
        healthy_pct: reading.dist.healthy,
        moderate_pct: reading.dist.moderate,
        stressed_pct: reading.dist.stressed,
        bare_pct: reading.dist.bare,
        source,
      }, { onConflict: "farm_id,index_type,reading_date" });

      rows.push({ mean_value: reading.mean, reading_date: dateStr });
    }

    // Generate alerts based on readings
    const recent = rows.filter(r => {
      const ageDays = (Date.now() - new Date(r.reading_date).getTime()) / 86400000;
      return ageDays <= 7;
    });

    if (recent.length > 0) {
      const lowest = recent.reduce((a, b) => (a.mean_value < b.mean_value ? a : b));
      if (lowest.mean_value < 0.25) {
        await admin.from("farm_alerts").insert({
          farm_id,
          alert_type: "low_vegetation",
          severity: "critical",
          title: "Critical vegetation stress detected",
          body: `NDVI dropped to ${Number(lowest.mean_value).toFixed(2)} on ${lowest.reading_date}. Immediate inspection recommended.`,
          metadata: { mean_value: lowest.mean_value, date: lowest.reading_date },
        });
      } else if (lowest.mean_value < 0.4) {
        await admin.from("farm_alerts").insert({
          farm_id,
          alert_type: "moderate_stress",
          severity: "warning",
          title: "Moderate vegetation stress",
          body: `NDVI at ${Number(lowest.mean_value).toFixed(2)} on ${lowest.reading_date}. Monitor closely.`,
          metadata: { mean_value: lowest.mean_value, date: lowest.reading_date },
        });
      }
    }

    return new Response(
      JSON.stringify({ ok: true, rows_written: rows.length, source: useReal ? "copernicus" : "synthetic" }),
      { headers: { ...cors, "Content-Type": "application/json" } },
    );
  } catch (e: any) {
    return new Response(
      JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }
});
