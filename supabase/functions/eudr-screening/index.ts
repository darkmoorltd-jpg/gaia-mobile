import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_GEOMETRY_BYTES = 1_000_000;
const MAX_COORDINATES = 20_000;

function validateGeometry(geometry: any): string | null {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) || !Array.isArray(geometry.coordinates)) {
    return "A saved Polygon or MultiPolygon boundary is required";
  }
  let count = 0;
  const walk = (node: any): boolean => {
    if (!Array.isArray(node)) return false;
    if (node.length >= 2 && typeof node[0] === "number" && typeof node[1] === "number") {
      count++;
      return Number.isFinite(node[0]) && Number.isFinite(node[1]) &&
        node[0] >= -180 && node[0] <= 180 && node[1] >= -90 && node[1] <= 90;
    }
    return node.length > 0 && node.every(walk);
  };
  if (!walk(geometry.coordinates) || count < 4 || count > MAX_COORDINATES) {
    return "Boundary coordinates are invalid or exceed the screening limit";
  }
  if (new TextEncoder().encode(JSON.stringify(geometry)).length > MAX_GEOMETRY_BYTES) {
    return "Boundary geometry is too large";
  }
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "METHOD_NOT_ALLOWED", error: "POST required" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ ok: false, code: "AUTH_REQUIRED", error: "A valid user session is required" }, 401);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const apiKey = Deno.env.get("GFW_API_KEY");
    if (!url || !anon || !service) return json({ ok: false, code: "SERVER_CONFIG_ERROR", error: "Screening service is not configured" }, 503);
    if (!apiKey) return json({ ok: false, code: "GFW_NOT_CONFIGURED", error: "Forest disturbance provider is not configured" }, 503);

    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${match[1]}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await userClient.auth.getUser(match[1]);
    const user = authData?.user;
    if (authError || !user) return json({ ok: false, code: "AUTH_INVALID", error: "A valid user session is required" }, 401);

    let body: any;
    try { body = await req.json(); } catch { return json({ ok: false, code: "INVALID_JSON", error: "Request body must be valid JSON" }, 400); }
    const farmId = typeof body?.farm_id === "string" ? body.farm_id : "";
    const plotId = body?.plot_id == null || body.plot_id === "" ? null : String(body.plot_id);
    if (!UUID.test(farmId) || (plotId && !UUID.test(plotId))) {
      return json({ ok: false, code: "INVALID_IDENTIFIER", error: "Valid farm_id and optional plot_id UUIDs are required" }, 400);
    }

    const { data: farm, error: farmError } = await admin.from("farms")
      .select("id,user_id,boundary").eq("id", farmId).maybeSingle();
    if (farmError) return json({ ok: false, code: "FARM_LOOKUP_FAILED", error: "Farm access could not be verified" }, 503);
    if (!farm) return json({ ok: false, code: "FARM_NOT_FOUND", error: "Farm not found" }, 404);

    let assignedAgent: string | null = null;
    if (farm.user_id) {
      const { data: registry, error: registryError } = await admin.from("farmer_registry")
        .select("registered_by_agent").eq("user_id", farm.user_id).maybeSingle();
      if (registryError) return json({ ok: false, code: "ACCESS_CHECK_FAILED", error: "Farm access could not be verified" }, 503);
      assignedAgent = registry?.registered_by_agent || null;
    }
    const [adminResult, ministryResult] = await Promise.all([
      userClient.rpc("is_admin"),
      userClient.rpc("is_ministry"),
    ]);
    if (adminResult.error || ministryResult.error) {
      return json({ ok: false, code: "ACCESS_CHECK_FAILED", error: "Farm access could not be verified" }, 503);
    }
    let activeAgent = false;
    if (assignedAgent === user.id) {
      const { data: agent, error: agentError } = await admin.from("agents").select("user_id")
        .eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (agentError) return json({ ok: false, code: "ACCESS_CHECK_FAILED", error: "Farm access could not be verified" }, 503);
      activeAgent = !!agent;
    }
    if (farm.user_id !== user.id && !activeAgent && adminResult.data !== true && ministryResult.data !== true) {
      return json({ ok: false, code: "FARM_ACCESS_DENIED", error: "Not authorised for this farm" }, 403);
    }

    let geometry: any = farm.boundary;
    if (plotId) {
      const { data: plot, error } = await admin.from("farm_plots")
        .select("id,farm_id,farmer_id,polygon").eq("id", plotId).eq("farm_id", farmId).maybeSingle();
      if (error) return json({ ok: false, code: "PLOT_LOOKUP_FAILED", error: "Plot access could not be verified" }, 503);
      if (!plot) return json({ ok: false, code: "PLOT_NOT_FOUND", error: "Plot not found for this farm" }, 404);
      if (plot.farmer_id && plot.farmer_id !== farm.user_id) {
        return json({ ok: false, code: "PLOT_OWNERSHIP_MISMATCH", error: "Plot ownership does not match the farm" }, 409);
      }
      geometry = plot.polygon;
    }
    const geometryError = validateGeometry(geometry);
    if (geometryError) return json({ ok: false, code: "INVALID_SAVED_GEOMETRY", error: geometryError }, 422);

    const startDate = "2021-01-01";
    const endDate = new Date().toISOString().slice(0, 10);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);
    let response: Response;
    try {
      response = await fetch("https://data-api.globalforestwatch.org/analysis/zonal", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify({
          geometry,
          sum: ["area__ha"],
          group_by: ["umd_glad_alerts__date", "umd_glad_alerts__confidence"],
          start_date: startDate,
          end_date: endDate,
        }),
        signal: controller.signal,
      });
    } catch {
      return json({ ok: false, code: "FOREST_PROVIDER_UNAVAILABLE", error: "Forest disturbance provider did not respond within the allowed time" }, 502);
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) {
      return json({ ok: false, code: "FOREST_PROVIDER_ERROR", error: "Forest disturbance provider rejected the screening request", provider_status: response.status }, 502);
    }
    let payload: any;
    try { payload = await response.json(); } catch {
      return json({ ok: false, code: "FOREST_PROVIDER_INVALID_RESPONSE", error: "Forest monitoring provider returned invalid JSON" }, 502);
    }
    const records = Array.isArray(payload?.data) ? payload.data : [];
    const alerts = records.map((r: any) => ({
      date: r.umd_glad_alerts__date ?? r.date ?? null,
      confidence: r.umd_glad_alerts__confidence ?? r.confidence ?? "unclassified",
      area_ha: Number(r.area__ha ?? r.area_ha ?? 0),
    })).filter((r: any) => Number.isFinite(r.area_ha) && r.area_ha > 0);
    const totalArea = alerts.reduce((sum: number, r: any) => sum + r.area_ha, 0);

    return json({
      ok: true,
      farm_id: farmId,
      plot_id: plotId,
      screening_status: alerts.length ? "potential_disturbance_detected" : "no_alerts_returned",
      legal_compliance_status: "not_assessed",
      screening_scope: { dataset: "Global Forest Watch GLAD disturbance alerts", start_date: startDate, end_date: endDate },
      alert_count: alerts.length,
      alert_area_ha: Number(totalArea.toFixed(4)),
      alerts,
      baseline: {
        status: "not_assessed",
        source: "JRC Global Forest Cover 2020 V4",
        resolution_m: 10,
        note: "The 2020 forest baseline has not been spatially intersected with this plot. No EUDR clearance can be inferred.",
      },
      limitations: [
        "GLAD alerts are disturbance indicators and do not establish forest conversion to agricultural use.",
        "No alerts returned is not proof of no deforestation.",
        "The 2020 forest baseline and historical land-use evidence have not been assessed.",
        "This screening is not an EUDR risk assessment, due diligence conclusion, or statutory Due Diligence Statement.",
      ],
      provenance: {
        provider: "Global Forest Watch Data API",
        endpoint: "https://data-api.globalforestwatch.org/analysis/zonal",
        query_parameters: { start_date: startDate, end_date: endDate, group_by: ["umd_glad_alerts__date", "umd_glad_alerts__confidence"], sum: ["area__ha"] },
        retrieved_at: new Date().toISOString(),
        geometry_source: plotId ? "saved_farm_plot.polygon" : "saved_farm.boundary",
        geometry_sha256: await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(geometry))).then((digest) => Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")),
        provider_dataset_version: payload?.metadata?.version ?? payload?.version ?? null,
        provider_record_count: records.length,
      },
    });
  } catch {
    return json({ ok: false, code: "SCREENING_INTERNAL_ERROR", error: "EUDR screening could not be completed" }, 500);
  }
});
