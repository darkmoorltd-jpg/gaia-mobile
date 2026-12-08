import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

// CDSE credentials — server-side only, never shipped to mobile
const CDSE_CLIENT_ID = Deno.env.get("CDSE_CLIENT_ID")!;
const CDSE_CLIENT_SECRET = Deno.env.get("CDSE_CLIENT_SECRET")!;
const TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STATS_URL = "https://sh.dataspace.copernicus.eu/api/v1/statistics";

// Index definitions — each specifies bands + formula + evalscript
const INDEX_DEFS: Record<string, { bands: string[]; formula: string; validRange: [number, number] }> = {
  NDVI: {
    bands: ["B04", "B08", "SCL", "dataMask"],
    formula: "(B08 - B04) / (B08 + B04 + 0.0001)",
    validRange: [-1, 1],
  },
  NDMI: {
    bands: ["B08", "B11", "SCL", "dataMask"],
    formula: "(B08 - B11) / (B08 + B11 + 0.0001)",
    validRange: [-1, 1],
  },
  NDWI: {
    bands: ["B03", "B08", "SCL", "dataMask"],
    formula: "(B03 - B08) / (B03 + B08 + 0.0001)",
    validRange: [-1, 1],
  },
  SAVI: {
    bands: ["B04", "B08", "SCL", "dataMask"],
    formula: "((B08 - B04) / (B08 + B04 + 0.5)) * 1.5",
    validRange: [-1, 1],
  },
  EVI: {
    bands: ["B02", "B04", "B08", "SCL", "dataMask"],
    formula: "2.5 * (B08 - B04) / (B08 + 6*B04 - 7.5*B02 + 1 + 0.0001)",
    validRange: [-1, 1],
  },
  NDRE: {
    bands: ["B05", "B08", "SCL", "dataMask"],
    formula: "(B08 - B05) / (B08 + B05 + 0.0001)",
    validRange: [-1, 1],
  },
};

function buildEvalscript(index: string): string {
  const def = INDEX_DEFS[index];
  return `//VERSION=3
function setup() {
  return {
    input: ${JSON.stringify(def.bands)},
    output: [
      { id: "data", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  // Mask clouds + shadows using SCL classes 3, 8, 9, 10, 11
  var valid = s.dataMask;
  var scl = s.SCL;
  if (scl === 3 || scl === 8 || scl === 9 || scl === 10 || scl === 11) valid = 0;
  var val = ${def.formula};
  // Clamp to valid range
  if (val < ${def.validRange[0]} || val > ${def.validRange[1]}) valid = 0;
  return { data: [val], dataMask: [valid] };
}`;
}

let cachedToken: { token: string; expires: number } | null = null;

async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60000) {
    return cachedToken.token;
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: CDSE_CLIENT_ID,
    client_secret: CDSE_CLIENT_SECRET,
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) throw new Error(`CDSE token failed: ${res.status}`);
  const data = await res.json();
  cachedToken = {
    token: data.access_token,
    expires: Date.now() + (data.expires_in * 1000),
  };
  return data.access_token;
}

function classifyIndex(index: string, mean: number): { healthy: number; moderate: number; stressed: number; bare: number } {
  // Buckets tuned for vegetation indices (NDVI/SAVI/EVI/NDRE)
  // For moisture indices (NDMI/NDWI) the same thresholds apply because higher = wetter/greener
  if (mean >= 0.6) return { healthy: 100, moderate: 0, stressed: 0, bare: 0 };
  if (mean >= 0.4) return { healthy: 0, moderate: 100, stressed: 0, bare: 0 };
  if (mean >= 0.2) return { healthy: 0, moderate: 0, stressed: 100, bare: 0 };
  return { healthy: 0, moderate: 0, stressed: 0, bare: 100 };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("not authenticated");

    const body = await req.json();
    const { farm_id, index_type = "NDVI", days_back = 30 } = body;
    if (!farm_id) throw new Error("farm_id required");
    if (!INDEX_DEFS[index_type]) throw new Error(`invalid index: ${index_type}`);
    if (days_back < 1 || days_back > 365) throw new Error("days_back out of range");

    // 1. Fetch farm polygon (admin client bypasses RLS — we check ownership explicitly)
    const { data: farm, error: farmErr } = await admin
      .from("farms")
      .select("id, user_id, polygon, name")
      .eq("id", farm_id)
      .single();
    if (farmErr || !farm) throw new Error("farm not found");
    if (farm.user_id !== user.id) throw new Error("not your farm");
    if (!farm.polygon) throw new Error("farm has no polygon — draw the boundary first");

    const polygon = typeof farm.polygon === "string" ? JSON.parse(farm.polygon) : farm.polygon;
    if (polygon.type !== "Polygon") throw new Error("polygon geometry required");

    // 2. Date range
    const now = new Date();
    const from = new Date(now.getTime() - days_back * 86400000);
    const timeFrom = from.toISOString();
    const timeTo = now.toISOString();

    // 3. CDSE Statistical API request
    const token = await getToken();
    const requestBody = {
      input: {
        bounds: {
          geometry: polygon,
          properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" },
        },
        data: [{
          type: "sentinel-2-l2a",
          dataFilter: { maxCloudCoverage: 40 },
        }],
      },
      aggregation: {
        timeRange: { from: timeFrom, to: timeTo },
        aggregationInterval: { of: "P10D" }, // 10-day composites
        evalscript: buildEvalscript(index_type),
        resx: 10,
        resy: 10,
      },
      calculations: {
        default: {
          statistics: {
            default: {
              percentiles: { k: [10, 50, 90] },
            },
          },
        },
      },
    };

    const statsRes = await fetch(STATS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!statsRes.ok) {
      const errText = await statsRes.text();
      throw new Error(`CDSE Statistical API ${statsRes.status}: ${errText.slice(0, 300)}`);
    }

    const statsJson = await statsRes.json();

    // 4. Parse into snapshots
    const intervals = statsJson?.data || [];
    const rows: any[] = [];

    for (const interval of intervals) {
      const fromDate = interval.interval?.from;
      if (!fromDate) continue;
      const capturedDate = fromDate.split("T")[0];

      const bands = interval.outputs?.data?.bands?.B0;
      if (!bands || !bands.stats) continue;

      const stats = bands.stats;
      const mean = stats.mean;
      const min = stats.min;
      const max = stats.max;
      const stdev = stats.stdev;
      const p10 = stats.percentiles?.["10.0"] ?? stats.percentiles?.["10"];
      const p50 = stats.percentiles?.["50.0"] ?? stats.percentiles?.["50"];
      const p90 = stats.percentiles?.["90.0"] ?? stats.percentiles?.["90"];

      if (mean == null) continue;

      // Cloud coverage from dataMask statistics (if present)
      const maskStats = interval.outputs?.dataMask?.bands?.B0?.stats;
      const validRatio = maskStats?.sampleCount && bands.stats?.sampleCount
        ? bands.stats.sampleCount / maskStats.sampleCount
        : 1;
      const cloudPct = Math.max(0, (1 - validRatio) * 100);

      const buckets = classifyIndex(index_type, mean);

      rows.push({
        farm_id,
        captured_date: capturedDate,
        index_type,
        mean_value: mean,
        min_value: min,
        max_value: max,
        p10, p50, p90,
        std_dev: stdev,
        pixel_count: bands.stats?.sampleCount || null,
        cloud_pct: cloudPct,
        healthy_pct: buckets.healthy,
        moderate_pct: buckets.moderate,
        stressed_pct: buckets.stressed,
        bare_pct: buckets.bare,
        source: "sentinel-2-l2a",
        raw_response: interval,
      });
    }

    // 5. Upsert snapshots
    if (rows.length > 0) {
      const { error: upsertErr } = await admin
        .from("farm_satellite_snapshots")
        .upsert(rows, { onConflict: "farm_id,captured_date,index_type" });
      if (upsertErr) throw new Error("snapshot insert: " + upsertErr.message);
    }

    // 6. Compute overall status from latest
    const latest = rows[rows.length - 1];
    const status = !latest ? "unknown"
      : latest.mean_value >= 0.6 ? "healthy"
      : latest.mean_value >= 0.4 ? "moderate"
      : latest.mean_value >= 0.2 ? "stressed"
      : "bare";

    return new Response(JSON.stringify({
      ok: true,
      farm_id,
      index_type,
      snapshots_written: rows.length,
      latest: latest ? {
        captured_date: latest.captured_date,
        mean: latest.mean_value,
        p10: latest.p10,
        p90: latest.p90,
        cloud_pct: latest.cloud_pct,
        status,
      } : null,
      history: rows.map(r => ({
        date: r.captured_date,
        mean: r.mean_value,
        p10: r.p10,
        p90: r.p90,
        cloud_pct: r.cloud_pct,
      })),
    }), { headers: { ...cors, "Content-Type": "application/json" } });

  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
