import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const deepseekKey = Deno.env.get("DEEPSEEK_API_KEY");
  if (!url || !anon || !service) return json({ error: "service_not_configured" }, 503);
  if (!deepseekKey) return json({ error: "deepseek_api_key_not_configured" }, 503);

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return json({ error: "unauthorized" }, 401);
  const token = auth.slice(7).trim();
  if (!token) return json({ error: "unauthorized" }, 401);

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);
  const userId = authData.user.id;

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
  const farmId = typeof body.farm_id === "string" ? body.farm_id : "";
  const plotId = typeof body.plot_id === "string" ? body.plot_id : null;
  const question = typeof body.question === "string" ? body.question.trim() : "Give me an evidence-based farm status and the most important next actions.";
  if (!/^[0-9a-f-]{36}$/i.test(farmId)) return json({ error: "valid_farm_id_required" }, 400);
  if (question.length < 3 || question.length > 1800) return json({ error: "question_length_invalid" }, 400);
  if (plotId && !/^[0-9a-f-]{36}$/i.test(plotId)) return json({ error: "invalid_plot_id" }, 400);

  // Authorization must be established with the caller JWT before privileged reads.
  const { data: ownedFarm, error: ownedError } = await userClient.from("farms")
    .select("id,user_id,name,crop,area_hectares,area_acres,centroid_lat,centroid_lng,centroid_lon,state,lga,community,ward,country_code")
    .eq("id", farmId).eq("user_id", userId).maybeSingle();
  if (ownedError) return json({ error: "farm_access_check_failed" }, 503);

  let approvedAgentLink: any = null;
  if (!ownedFarm) {
    const { data, error } = await userClient.from("farmer_farms")
      .select("id,name,satellite_farm_id,satellite_plot_id,boundary_status,is_archived,polygon_area_hectares,centroid_lat,centroid_lon,enterprise_category,enterprise_subcategory,country_code,state,lga,community,ward")
      .eq("farmer_user_id", userId).eq("satellite_farm_id", farmId)
      .eq("boundary_status", "approved").eq("is_archived", false).maybeSingle();
    if (error) return json({ error: "farm_access_check_failed" }, 503);
    approvedAgentLink = data;
    if (!approvedAgentLink) return json({ error: "farm_not_found_or_access_denied" }, 404);
    if (plotId && approvedAgentLink.satellite_plot_id !== plotId) return json({ error: "plot_access_denied" }, 404);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  let farm = ownedFarm;
  if (!farm) {
    const { data, error } = await admin.from("farms")
      .select("id,name,crop,area_hectares,area_acres,centroid_lat,centroid_lng,centroid_lon,state,lga,community,ward,country_code")
      .eq("id", farmId).maybeSingle();
    if (error) return json({ error: "farm_lookup_failed" }, 503);
    farm = data ?? {
      id: farmId, name: approvedAgentLink.name,
      crop: approvedAgentLink.enterprise_subcategory ?? approvedAgentLink.enterprise_category,
      area_hectares: approvedAgentLink.polygon_area_hectares,
      centroid_lat: approvedAgentLink.centroid_lat, centroid_lng: approvedAgentLink.centroid_lon,
      state: approvedAgentLink.state, lga: approvedAgentLink.lga, community: approvedAgentLink.community,
      ward: approvedAgentLink.ward, country_code: approvedAgentLink.country_code,
    };
  }
  if (!farm) return json({ error: "farm_not_found" }, 404);

  let plot: any = null;
  const effectivePlotId = plotId ?? approvedAgentLink?.satellite_plot_id ?? null;
  if (effectivePlotId) {
    const { data, error } = await admin.from("farm_plots")
      .select("id,farm_id,plot_name,area_hectares,crop,soil_ph,soil_organic_carbon,soil_nitrogen,soil_sand_pct,soil_clay_pct,soil_silt_pct,soil_texture_class,soil_cec,soil_bulk_density,soil_quality_score,soil_grids_json,soil_grids_fetched_at")
      .eq("id", effectivePlotId).eq("farm_id", farmId).maybeSingle();
    if (error) return json({ error: "plot_context_unavailable" }, 503);
    if (!data) return json({ error: "plot_not_found" }, 404);
    plot = data;
  } else if (ownedFarm) {
    const { data, error } = await admin.from("farm_plots")
      .select("id,farm_id,plot_name,area_hectares,crop,soil_ph,soil_organic_carbon,soil_nitrogen,soil_sand_pct,soil_clay_pct,soil_silt_pct,soil_texture_class,soil_cec,soil_bulk_density,soil_quality_score,soil_grids_json,soil_grids_fetched_at")
      .eq("farm_id", farmId).eq("farmer_id", userId).eq("is_active", true).limit(10);
    if (error) return json({ error: "plot_context_unavailable" }, 503);
    plot = data ?? [];
  }

  const { data: weather, error: weatherError } = await admin.from("farm_weather_cache")
    .select("current_weather,daily_forecast,fetched_at,fetch_source")
    .eq("farm_id", farmId).maybeSingle();
  if (weatherError) return json({ error: "weather_context_unavailable" }, 503);

  const context = {
    farm: {
      id: farm.id, name: farm.name, crop: farm.crop, area_hectares: farm.area_hectares,
      area_acres: farm.area_acres, centroid_lat: farm.centroid_lat,
      centroid_lon: farm.centroid_lng ?? farm.centroid_lon,
      location: [farm.community, farm.ward, farm.lga, farm.state, farm.country_code].filter(Boolean).join(", "),
    },
    plot,
    weather: weather ? {
      current: weather.current_weather, next_7_days: weather.daily_forecast,
      fetched_at: weather.fetched_at, source: weather.fetch_source,
    } : null,
    data_quality: {
      weather_available: !!weather,
      soil_available: !!(plot && !Array.isArray(plot) && (plot.soil_ph != null || plot.soil_grids_json)),
      note: "Missing data is unknown, not zero. Soil estimates and measurements must never be conflated.",
    },
  };

  const system = `You are GAIA, an agricultural decision-support system. DeepSeek is the reasoning engine; the supplied GAIA farm records are the only farm-specific evidence in this request.
Rules:
- Never invent measurements, field history, crop stage, soil test results, rainfall observations, or farm operations.
- Label evidence as measured, provider forecast, model estimate, or farmer-reported when the provenance is available.
- If essential data is missing, state what is missing and ask for field inspection or sampling rather than guessing.
- Do not prescribe exact fertiliser or pesticide rates without crop, growth stage, local label guidance, and adequate soil/field evidence.
- Treat weather forecasts as forecasts, not observations.
- Give practical, prioritised actions and explain the evidence and uncertainty for each.
- Do not claim satellite analysis exists unless satellite data is present in the supplied context.
- Return concise Markdown with headings: Farm Status, Evidence Available, Risks & Unknowns, Recommended Next Actions, Data Needed.
- This is decision support, not a substitute for local agronomist or veterinary assessment.`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${deepseekKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-reasoner",
        messages: [
          { role: "system", content: system },
          { role: "user", content: `Farmer's request: ${question}\n\nVerified GAIA context (JSON):\n${JSON.stringify(context)}` },
        ],
        max_tokens: 2200,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.error("deepseek_provider_error", response.status);
      return json({ error: response.status === 429 ? "reasoning_rate_limited" : "reasoning_provider_unavailable" }, response.status === 429 ? 429 : 502);
    }
    const result = await response.json();
    const answer = result?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) return json({ error: "empty_reasoning_response" }, 502);
    return json({
      ok: true, answer, model: "deepseek-reasoner",
      generated_at: new Date().toISOString(),
      evidence: {
        farm_record: "verified_access",
        weather: weather ? { source: weather.fetch_source, fetched_at: weather.fetched_at } : null,
        plot_id: effectivePlotId,
        soil_status: context.data_quality.soil_available ? "available_not_independently_validated" : "missing",
      },
      disclaimer: "GAIA decision support. Validate high-impact field actions with a qualified local agronomist.",
    });
  } catch (error) {
    console.error("farm_reasoning_failed", error);
    return json({ error: "reasoning_request_failed" }, 502);
  } finally { clearTimeout(timeout); }
});
