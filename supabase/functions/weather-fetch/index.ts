import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CACHE_TTL_MINUTES = 180; // 3 hours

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

    const { farm_id } = await req.json();
    if (!farm_id) throw new Error("farm_id required");

    // Check cache freshness
    const { data: cached } = await admin
      .from("farm_weather_cache")
      .select("*")
      .eq("farm_id", farm_id)
      .maybeSingle();

    if (cached && cached.fetched_at) {
      const ageMin = (Date.now() - new Date(cached.fetched_at).getTime()) / 60000;
      if (ageMin < CACHE_TTL_MINUTES) {
        return new Response(
          JSON.stringify({
            ok: true,
            cached: true,
            current: cached.current_weather,
            daily: cached.daily_forecast,
            fetched_at: cached.fetched_at,
            age_minutes: Math.round(ageMin),
          }),
          { headers: { ...cors, "Content-Type": "application/json" } },
        );
      }
    }

    // Get farm lat/lon
    const { data: farm, error: farmErr } = await admin
      .from("farms")
      .select("id, centroid_lat, centroid_lng, centroid_lon")
      .eq("id", farm_id)
      .single();

    if (farmErr || !farm) throw new Error("farm not found");

    const lat = farm.centroid_lat;
    const lon = farm.centroid_lng ?? farm.centroid_lon;

    if (lat == null || lon == null) {
      return new Response(
        JSON.stringify({ ok: false, reason: "farm has no centroid" }),
        { headers: { ...cors, "Content-Type": "application/json" } },
      );
    }

    // Open-Meteo — free, no API key
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code` +
      `&timezone=Africa%2FLagos&forecast_days=7`;

    const meteoRes = await fetch(url);
    if (!meteoRes.ok) throw new Error(`open-meteo ${meteoRes.status}`);
    const meteo = await meteoRes.json();

    // Normalize daily into array of {date, tmax, tmin, rain, rain_prob, code}
    const daily = (meteo.daily?.time ?? []).map((date: string, i: number) => ({
      date,
      tmax: meteo.daily.temperature_2m_max?.[i] ?? null,
      tmin: meteo.daily.temperature_2m_min?.[i] ?? null,
      precipitation_sum: meteo.daily.precipitation_sum?.[i] ?? 0,
      precipitation_probability_max: meteo.daily.precipitation_probability_max?.[i] ?? 0,
      weather_code: meteo.daily.weather_code?.[i] ?? 0,
    }));

    const current = {
      temperature: meteo.current?.temperature_2m ?? null,
      humidity: meteo.current?.relative_humidity_2m ?? null,
      precipitation: meteo.current?.precipitation ?? 0,
      weather_code: meteo.current?.weather_code ?? 0,
      wind_speed: meteo.current?.wind_speed_10m ?? null,
    };

    // Upsert cache
    await admin.from("farm_weather_cache").upsert(
      {
        farm_id,
        latitude: lat,
        longitude: lon,
        current_weather: current,
        daily_forecast: daily,
        fetched_at: new Date().toISOString(),
        fetch_source: "open-meteo",
      },
      { onConflict: "farm_id" },
    );

    return new Response(
      JSON.stringify({
        ok: true,
        cached: false,
        current,
        daily,
        fetched_at: new Date().toISOString(),
        age_minutes: 0,
      }),
      { headers: { ...cors, "Content-Type": "application/json" } },
    );
  } catch (e: any) {
    return new Response(
      JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }
});
