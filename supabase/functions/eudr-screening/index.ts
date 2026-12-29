import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST required" }, 405);

  try {
    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) throw new Error("Supabase service is not configured");

    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const admin = createClient(url, service);
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) return json({ ok: false, error: "Authentication required" }, 401);

    const body = await req.json();
    const farmId = String(body.farm_id || "");
    const plotId = body.plot_id ? String(body.plot_id) : null;
    if (!farmId) throw new Error("farm_id is required");

    const { data: farm, error: farmError } = await admin.from("farms")
      .select("id,user_id,boundary").eq("id", farmId).maybeSingle();
    if (farmError || !farm) throw new Error("Farm not found");

    let assignedAgent: string | null = null;
    if (farm.user_id) {
      const { data: registry } = await admin.from("farmer_registry")
        .select("registered_by_agent").eq("user_id", farm.user_id).maybeSingle();
      assignedAgent = registry?.registered_by_agent || null;
    }
    const { data: isAdmin } = await userClient.rpc("is_admin");
    const { data: isMinistry } = await userClient.rpc("is_ministry");
    let activeAgent = false;
    if (assignedAgent === user.id) {
      const { data: agent } = await admin.from("agents").select("user_id")
        .eq("user_id", user.id).eq("status", "active").maybeSingle();
      activeAgent = !!agent;
    }
    if (farm.user_id !== user.id && !activeAgent && !isAdmin && !isMinistry) {
      return json({ ok: false, error: "Not authorised for this farm" }, 403);
    }

    let geometry: any = farm.boundary;
    if (plotId) {
      const { data: plot, error } = await admin.from("farm_plots")
        .select("id,farm_id,farmer_id,polygon").eq("id", plotId).eq("farm_id", farmId).maybeSingle();
      if (error || !plot) throw new Error("Plot not found for this farm");
      if (plot.farmer_id && plot.farmer_id !== farm.user_id) throw new Error("Plot ownership mismatch");
      geometry = plot.polygon;
    }
    if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) {
      throw new Error("A saved plot polygon is required for EUDR screening");
    }

    const apiKey = Deno.env.get("GFW_API_KEY");
    if (!apiKey) {
      return json({
        ok: false,
        code: "GFW_NOT_CONFIGURED",
        error: "Forest disturbance screening is not configured. Add GFW_API_KEY to Supabase Edge Function secrets.",
      }, 503);
    }

    // GLAD alerts are disturbance signals, not proof that forest was converted to agricultural use.
    const response = await fetch("https://data-api.globalforestwatch.org/analysis/zonal", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({
        geometry,
        sum: ["area__ha"],
        group_by: ["umd_glad_alerts__date", "umd_glad_alerts__confidence"],
        start_date: "2021-01-01",
        end_date: new Date().toISOString().slice(0, 10),
      }),
    });
    const raw = await response.text();
    if (!response.ok) {
      throw new Error(`Global Forest Watch query failed (${response.status}): ${raw.slice(0, 500)}`);
    }
    let payload: any;
    try { payload = JSON.parse(raw); } catch { throw new Error("Forest monitoring provider returned invalid JSON"); }
    const records = Array.isArray(payload?.data) ? payload.data : [];
    const normalised = records.map((r: any) => ({
      date: r.umd_glad_alerts__date ?? r.date ?? null,
      confidence: r.umd_glad_alerts__confidence ?? r.confidence ?? "unclassified",
      area_ha: Number(r.area__ha ?? r.area_ha ?? 0),
    })).filter((r: any) => r.area_ha > 0);
    const totalArea = normalised.reduce((sum: number, r: any) => sum + r.area_ha, 0);

    return json({
      ok: true,
      farm_id: farmId,
      plot_id: plotId,
      status: normalised.length ? "potential_disturbance_detected" : "no_alerts_returned",
      screening_scope: "GLAD forest disturbance alerts from 2021-01-01 onward",
      alert_count: normalised.length,
      alert_area_ha: Number(totalArea.toFixed(4)),
      alerts: normalised,
      baseline: {
        status: "not_assessed",
        source: "JRC Global Forest Cover 2020 V4",
        resolution_m: 10,
        note: "The 2020 forest baseline has not yet been spatially intersected with this plot. No EUDR clearance can be inferred.",
      },
      limitation: "GLAD alerts indicate possible vegetation/forest disturbance. They do not establish EUDR deforestation, which requires evidence of forest conversion to agricultural use. Review imagery, land use, dates and field evidence.",
      sources: [
        "Global Forest Watch GLAD disturbance alerts",
        "European Commission JRC Global Forest Cover 2020 V4 (baseline pending)",
      ],
    });
  } catch (error: any) {
    return json({ ok: false, error: error?.message || "EUDR screening failed" }, 400);
  }
});
