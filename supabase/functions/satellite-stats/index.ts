import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type IndexType = "NDVI" | "NDMI" | "NDWI" | "SAVI" | "EVI";

function evalscriptFor(indexType: IndexType): string {
  const expression: Record<IndexType, string> = {
    NDVI: "(s.B08 - s.B04) / (s.B08 + s.B04)",
    NDMI: "(s.B08 - s.B11) / (s.B08 + s.B11)",
    NDWI: "(s.B03 - s.B08) / (s.B03 + s.B08)",
    SAVI: "1.5 * (s.B08 - s.B04) / (s.B08 + s.B04 + 0.5)",
    EVI: "2.5 * (s.B08 - s.B04) / (s.B08 + 6.0 * s.B04 - 7.5 * s.B02 + 1.0)",
  };
  return `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B02", "B03", "B04", "B08", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "index", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  const cloudOrShadow = [3, 8, 9, 10, 11].includes(s.SCL);
  const value = ${expression[indexType]};
  const valid = s.dataMask * (!cloudOrShadow && Number.isFinite(value) ? 1 : 0);
  return {
    index: [valid ? value : 0],
    dataMask: [valid]
  };
}`;
}

async function getCopernicusToken(clientId: string, clientSecret: string): Promise<string> {
  const response = await fetch(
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
  if (!response.ok) throw new Error(`Copernicus authentication failed (${response.status})`);
  const payload = await response.json();
  if (!payload.access_token) throw new Error("Copernicus did not return an access token");
  return payload.access_token;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "POST required" }), {
      status: 405, headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) throw new Error("Satellite service is not configured");

    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(url, serviceKey);
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) {
      return new Response(JSON.stringify({ ok: false, error: "Authentication required" }), {
        status: 401, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const farmId = body.farm_id as string | undefined;
    const plotId = body.plot_id as string | undefined;
    const indexType = (body.index_type || "NDVI") as IndexType;
    const daysBack = Math.min(90, Math.max(5, Number(body.days_back || 30)));
    if (!farmId) throw new Error("farm_id is required");
    if (!["NDVI", "NDMI", "NDWI", "SAVI", "EVI"].includes(indexType)) {
      throw new Error("Unsupported satellite index");
    }

    const { data: farm, error: farmError } = await admin
      .from("farms")
      .select("id,user_id,boundary")
      .eq("id", farmId)
      .maybeSingle();
    if (farmError || !farm) throw new Error("Farm not found");

    let assignedAgent: string | null = null;
    if (farm.user_id) {
      const { data: registry } = await admin
        .from("farmer_registry")
        .select("registered_by_agent")
        .eq("user_id", farm.user_id)
        .maybeSingle();
      assignedAgent = registry?.registered_by_agent || null;
    }
    const { data: adminFlag } = await userClient.rpc("is_admin");
    const { data: ministryFlag } = await userClient.rpc("is_ministry");
    let activeAgent = false;
    if (assignedAgent === user.id) {
      const { data: agent } = await admin.from("agents").select("user_id")
        .eq("user_id", user.id).eq("status", "active").maybeSingle();
      activeAgent = !!agent;
    }
    if (farm.user_id !== user.id && !activeAgent && !adminFlag && !ministryFlag) {
      return new Response(JSON.stringify({ ok: false, error: "Not authorised for this farm" }), {
        status: 403, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    let polygon: any = farm.boundary || null;
    if (plotId) {
      const { data: plot, error: plotError } = await admin.from("farm_plots")
        .select("id,farm_id,farmer_id,polygon")
        .eq("id", plotId).eq("farm_id", farmId).maybeSingle();
      if (plotError || !plot) throw new Error("Plot not found for this farm");
      if (plot.farmer_id && plot.farmer_id !== farm.user_id) {
        throw new Error("Plot ownership does not match the parent farm");
      }
      polygon = plot.polygon;
    }
    if (!polygon || polygon.type !== "Polygon") {
      throw new Error("A saved GeoJSON farm polygon is required before satellite analysis");
    }

    const clientId = Deno.env.get("COPERNICUS_CLIENT_ID");
    const clientSecret = Deno.env.get("COPERNICUS_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      return new Response(JSON.stringify({
        ok: false,
        error: "Real satellite processing is not configured. Copernicus credentials are required; no synthetic readings will be generated.",
      }), { status: 503, headers: { ...cors, "Content-Type": "application/json" } });
    }

    const token = await getCopernicusToken(clientId, clientSecret);
    const to = new Date();
    const from = new Date(to.getTime() - daysBack * 86400000);
    const isoDay = (d: Date) => d.toISOString().slice(0, 10);
    const fromDay = isoDay(from);
    const toDay = isoDay(to);

    const requestBody = {
      input: {
        bounds: {
          geometry: polygon,
          properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" },
        },
        data: [{
          type: "sentinel-2-l2a",
          dataFilter: { maxCloudCoverage: 80, mosaickingOrder: "leastCC" },
        }],
      },
      aggregation: {
        timeRange: { from: `${fromDay}T00:00:00Z`, to: `${toDay}T23:59:59Z` },
        aggregationInterval: { of: "P5D" },
        lastIntervalBehavior: "SHORTEN",
        evalscript: evalscriptFor(indexType),
        resx: 10,
        resy: 10,
      },
      calculations: {
        index: { statistics: { default: { percentiles: { k: [10, 50, 90] } } } },
      },
    };

    const statsResponse = await fetch("https://sh.dataspace.copernicus.eu/statistics/v1", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestBody),
    });
    if (!statsResponse.ok) {
      const detail = (await statsResponse.text()).slice(0, 1200);
      throw new Error(`Copernicus Statistics API failed (${statsResponse.status}): ${detail}`);
    }

    const statsPayload = await statsResponse.json();
    const intervals = Array.isArray(statsPayload?.data) ? statsPayload.data : [];
    const rows = [];
    for (const item of intervals) {
      const stats = item?.outputs?.index?.bands?.B0?.stats;
      const sampleCount = Number(stats?.sampleCount ?? 0);
      const noDataCount = Number(stats?.noDataCount ?? 0);
      const validPixelCount = Math.max(0, sampleCount - noDataCount);
      if (!stats || !Number.isFinite(Number(stats.mean)) || validPixelCount <= 0) continue;
      const intervalStart = item?.interval?.from || item?.interval?.to;
      if (!intervalStart) continue;
      const capturedDate = String(intervalStart).slice(0, 10);
      const percentile = (key: string) => {
        const values = stats.percentiles || {};
        const match = Object.keys(values).find((candidate) => Number(candidate) === Number(key));
        return match == null ? null : Number(values[match]);
      };
      const row = {
        farm_id: farmId,
        plot_id: plotId || null,
        captured_date: capturedDate,
        index_type: indexType,
        mean_value: Number(stats.mean),
        min_value: Number(stats.min),
        max_value: Number(stats.max),
        p10: percentile("10"),
        p50: percentile("50"),
        p90: percentile("90"),
        std_dev: stats.stDev == null ? null : Number(stats.stDev),
        pixel_count: validPixelCount,
        cloud_pct: null,
        healthy_pct: null,
        moderate_pct: null,
        stressed_pct: null,
        bare_pct: null,
        source: "copernicus-sentinel-2-l2a-statistics",
        raw_response: item,
      };
      const { error: writeError } = await admin.from("farm_satellite_snapshots")
        .upsert(row, { onConflict: "farm_id,plot_scope_id,captured_date,index_type" });
      if (writeError) throw new Error(`Could not persist satellite observation: ${writeError.message}`);
      rows.push({ captured_date: capturedDate, mean_value: row.mean_value, pixel_count: row.pixel_count });
    }

    return new Response(JSON.stringify({
      ok: true,
      farm_id: farmId,
      plot_id: plotId || null,
      index_type: indexType,
      source: "copernicus-sentinel-2-l2a",
      rows_written: rows.length,
      observations: rows,
      message: rows.length ? "Real Sentinel-2 observations stored." : "No usable Sentinel-2 observations were returned for this period. Try a wider date range.",
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (error: any) {
    return new Response(JSON.stringify({ ok: false, error: error?.message || "Satellite analysis failed" }), {
      status: 400, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
