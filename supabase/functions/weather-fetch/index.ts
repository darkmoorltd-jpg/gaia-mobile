import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const CACHE_TTL_MINUTES = 180;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return json({ error: "weather_service_not_configured" }, 503);

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) return json({ error: "unauthorized" }, 401);
    const token = authHeader.slice(7).trim();
    if (!token) return json({ error: "unauthorized" }, 401);

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "unauthorized" }, 401);
    const userId = authData.user.id;

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
    const farmId = typeof body.farm_id === "string" ? body.farm_id : "";
    const force = body.force === true;
    if (!/^[0-9a-f-]{36}$/i.test(farmId)) return json({ error: "valid_farm_id_required" }, 400);

    // Resolve access using the caller's JWT/RLS before any service-role query.
    const { data: ownedFarm, error: ownedError } = await userClient.from("farms")
      .select("id, user_id, centroid_lat, centroid_lng, centroid_lon")
      .eq("id", farmId).eq("user_id", userId).maybeSingle();
    if (ownedError) return json({ error: "farm_access_check_failed" }, 503);

    let farm = ownedFarm;
    if (!farm) {
      const { data: agentLink, error: agentError } = await userClient.from("farmer_farms")
        .select("satellite_farm_id, boundary_status, is_archived")
        .eq("farmer_user_id", userId).eq("satellite_farm_id", farmId)
        .eq("boundary_status", "approved").eq("is_archived", false).maybeSingle();
      if (agentError) return json({ error: "farm_access_check_failed" }, 503);
      if (!agentLink) return json({ error: "farm_not_found_or_access_denied" }, 404);

      // Agent-linked canonical farm is read only after the caller's approved link is verified.
      const adminForFarm = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await adminForFarm.from("farms")
        .select("id, user_id, centroid_lat, centroid_lng, centroid_lon").eq("id", farmId).maybeSingle();
      if (error) return json({ error: "farm_lookup_failed" }, 503);
      farm = data;
    }
    if (!farm) return json({ error: "farm_not_found" }, 404);

    const lat = Number(farm.centroid_lat);
    const lon = Number(farm.centroid_lng ?? farm.centroid_lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return json({ ok: false, reason: "farm_has_no_valid_centroid" }, 422);
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (!force) {
      const { data: cached, error: cacheError } = await admin.from("farm_weather_cache")
        .select("current_weather,daily_forecast,fetched_at,latitude,longitude")
        .eq("farm_id", farmId).maybeSingle();
      if (cacheError) return json({ error: "weather_cache_unavailable" }, 503);
      if (cached?.fetched_at) {
        const ageMinutes = (Date.now() - new Date(cached.fetched_at).getTime()) / 60000;
        if (Number.isFinite(ageMinutes) && ageMinutes >= 0 && ageMinutes < CACHE_TTL_MINUTES) {
          return json({ ok: true, cached: true, current: cached.current_weather, daily: cached.daily_forecast,
            fetched_at: cached.fetched_at, age_minutes: Math.round(ageMinutes), source: "open-meteo" });
        }
      }
    }

    const params = new URLSearchParams({
      latitude: String(lat), longitude: String(lon),
      current: "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
      daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code",
      timezone: "auto", forecast_days: "7",
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let meteo: any;
    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal: controller.signal });
      if (!response.ok) return json({ error: "weather_provider_unavailable", provider_status: response.status }, 502);
      meteo = await response.json();
    } finally { clearTimeout(timeout); }

    if (!meteo?.current || !Array.isArray(meteo?.daily?.time)) return json({ error: "invalid_weather_provider_response" }, 502);
    const daily = meteo.daily.time.map((date: string, i: number) => ({
      date,
      tmax: meteo.daily.temperature_2m_max?.[i] ?? null,
      tmin: meteo.daily.temperature_2m_min?.[i] ?? null,
      precipitation_sum: meteo.daily.precipitation_sum?.[i] ?? null,
      precipitation_probability_max: meteo.daily.precipitation_probability_max?.[i] ?? null,
      weather_code: meteo.daily.weather_code?.[i] ?? null,
    }));
    const current = {
      temperature: meteo.current.temperature_2m ?? null,
      humidity: meteo.current.relative_humidity_2m ?? null,
      precipitation: meteo.current.precipitation ?? null,
      weather_code: meteo.current.weather_code ?? null,
      wind_speed: meteo.current.wind_speed_10m ?? null,
    };
    const fetchedAt = new Date().toISOString();
    const { error: writeError } = await admin.from("farm_weather_cache").upsert({
      farm_id: farmId, latitude: lat, longitude: lon, current_weather: current,
      daily_forecast: daily, fetched_at: fetchedAt, fetch_source: "open-meteo",
    }, { onConflict: "farm_id" });
    if (writeError) return json({ error: "weather_cache_write_failed" }, 503);
    return json({ ok: true, cached: false, current, daily, fetched_at: fetchedAt, age_minutes: 0, source: "open-meteo" });
  } catch (error) {
    console.error("weather_fetch_failed", error);
    return json({ error: "weather_fetch_failed" }, 500);
  }
});
