import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

// SoilGrids property depth map (cm)
const DEPTHS = ["0-5cm", "5-15cm", "15-30cm", "30-60cm", "60-100cm", "100-200cm"];

// SoilGrids API property ids
const PROPERTIES = {
  phh2o: { label: "pH (H2O)",   divisor: 10 },       // returned *10
  soc:   { label: "Organic C",  divisor: 10 },       // dg/kg → g/kg
  nitrogen: { label: "Total N", divisor: 100 },      // cg/kg → g/kg
  sand:  { label: "Sand %",     divisor: 10 },
  clay:  { label: "Clay %",     divisor: 10 },
  silt:  { label: "Silt %",     divisor: 10 },
  cec:   { label: "CEC",        divisor: 10 },
  bdod:  { label: "Bulk density", divisor: 100 },    // cg/cm³ → g/cm³
  cfvo:  { label: "Coarse fragments %", divisor: 10 },
};

function classifyTexture(sand: number | null, clay: number | null, silt: number | null): string | null {
  if (sand == null || clay == null || silt == null) return null;
  const s = sand, c = clay, z = silt;
  if (c >= 40 && s <= 45 && z < 40) return "clay";
  if (c >= 35 && s > 45) return "sandy_clay";
  if (c >= 27 && s <= 20) return "silty_clay";
  if (c >= 20 && s > 45) return "sandy_clay_loam";
  if (c >= 27 && s <= 45) return "clay_loam";
  if (s > 52 && (c + z < 48)) return "sandy_loam";
  if (c >= 7 && c < 27 && z < 50 && (s <= 52 || (c + z >= 48 && s <= 80))) return "loam";
  if (z >= 50 && (c + z) >= 50 && c < 27) return "silt_loam";
  if (z >= 80 && c < 12) return "silt";
  if (s >= 85 && (c + z) < 15) return "sand";
  if (s >= 70 && (c + z) >= 15 && c < 30) return "loamy_sand";
  return "loam";
}

function computeQualityScore(p: any): number {
  // 0-100; higher is better agronomically
  let score = 50;
  if (p.ph != null) {
    // Ideal pH 5.5-7.0 for most crops; penalize extremes
    const dist = Math.max(0, Math.abs(p.ph - 6.25) - 0.75);
    score += Math.max(-30, 15 - dist * 10);
  }
  if (p.organic_carbon_g_per_kg != null) {
    score += Math.min(15, p.organic_carbon_g_per_kg / 2);
  }
  if (p.nitrogen_g_per_kg != null) {
    score += Math.min(10, p.nitrogen_g_per_kg / 0.2);
  }
  if (p.cec_cmol_per_kg != null) {
    score += Math.min(10, p.cec_cmol_per_kg);
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("not authenticated");

    const { lat, lon, plot_id } = await req.json();
    if (!lat || !lon) throw new Error("lat + lon required");
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("invalid coords");

    // ── check cache first ──
    const rlat = Math.round(lat * 100000) / 100000;
    const rlon = Math.round(lon * 100000) / 100000;
    const { data: cached } = await admin.from("soilgrids_cache")
      .select("*").eq("lat", rlat).eq("lon", rlon).maybeSingle();

    let response_json: any;
    let properties_summary: any;
    let quality_score: number;

    if (cached && (!cached.expires_at || new Date(cached.expires_at) > new Date())) {
      // cache hit
      await admin.from("soilgrids_cache").update({ hit_count: (cached.hit_count || 0) + 1 }).eq("id", cached.id);
      response_json = cached.response_json;
      properties_summary = cached.properties_summary;
      quality_score = Number(cached.soil_quality_score) || 0;
    } else {
      // ── call SoilGrids REST API ──
      // SoilGrids v2.0 expects repeated property= params, NOT comma-separated
      const propParams = Object.keys(PROPERTIES).map(p => `property=${p}`).join("&");
      const depthParams = DEPTHS.map(d => `depth=${d}`).join("&");
      const url = `https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${rlon}&lat=${rlat}&${propParams}&value=mean&${depthParams}`;

      // Retry up to 3 times with backoff (SoilGrids has occasional 500s)
      let resp: Response | null = null;
      let lastError = "";
      for (let attempt = 1; attempt <= 3; attempt++) {
        resp = await fetch(url, { headers: { "Accept": "application/json" } });
        if (resp.ok) break;
        lastError = `SoilGrids ${resp.status}: ${(await resp.text()).slice(0, 200)}`;
        console.warn(`[soilgrids] attempt ${attempt} failed: ${lastError}`);
        if (attempt < 3) await new Promise(r => setTimeout(r, 1000 * attempt));
      }
      if (!resp || !resp.ok) {
        throw new Error(`SoilGrids failed after 3 attempts: ${lastError}`);
      }
      response_json = await resp.json();

      // ── Proximity fallback: if ALL values are null, try 500m offsets ──
      // SoilGrids masks urban areas; nearby rural point may still have coverage
      const _hasValues = (resp: any) =>
        (resp.properties?.layers || []).some((l: any) =>
          (l.depths || []).some((d: any) => d.values?.mean != null));

      if (!_hasValues(response_json)) {
        console.log(`[soilgrids] null at (${rlon},${rlat}), trying nearby points`);
        // 500m ≈ 0.0045° lat, 0.0049° lon at equator
        const offsets = [
          [0.0045, 0], [-0.0045, 0], [0, 0.0049], [0, -0.0049],
          [0.0045, 0.0049], [-0.0045, -0.0049], [0.0045, -0.0049], [-0.0045, 0.0049],
          [0.009, 0], [-0.009, 0], [0, 0.0098], [0, -0.0098],
        ];
        for (const [dlat, dlon] of offsets) {
          const tryLat = rlat + dlat;
          const tryLon = rlon + dlon;
          const tryUrl = `https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${tryLon}&lat=${tryLat}&${propParams}&value=mean&${depthParams}`;
          try {
            const tryResp = await fetch(tryUrl, { headers: { "Accept": "application/json" } });
            if (tryResp.ok) {
              const tryJson = await tryResp.json();
              if (_hasValues(tryJson)) {
                console.log(`[soilgrids] found values at (${tryLon.toFixed(5)},${tryLat.toFixed(5)}) — offset ${dlat},${dlon}`);
                response_json = tryJson;
                response_json._fallback_offset = { dlat, dlon };
                break;
              }
            }
          } catch (e) { /* continue */ }
        }
      }

      // ── extract summary ──
      properties_summary = {};
      for (const layer of response_json.properties?.layers || []) {
        const prop = layer.name;
        const meta = PROPERTIES[prop as keyof typeof PROPERTIES];
        if (!meta) continue;
        // Take first two depths (0-5cm, 5-15cm) for topsoil
        let sum = 0, count = 0;
        for (const d of layer.depths || []) {
          const lbl = d.label;
          if (lbl === "0-5cm" || lbl === "5-15cm") {
            const v = d.values?.mean;
            if (v != null) { sum += v / meta.divisor; count++; }
          }
        }
        if (count > 0) {
          const keyMap: any = {
            phh2o: "ph", soc: "organic_carbon_g_per_kg", nitrogen: "nitrogen_g_per_kg",
            sand: "sand_pct", clay: "clay_pct", silt: "silt_pct",
            cec: "cec_cmol_per_kg", bdod: "bulk_density_g_per_cm3",
            cfvo: "coarse_fragments_pct",
          };
          properties_summary[keyMap[prop]] = Math.round((sum / count) * 100) / 100;
        }
      }

      if (properties_summary.sand_pct != null && properties_summary.clay_pct != null && properties_summary.silt_pct != null) {
        properties_summary.soil_texture_class = classifyTexture(
          properties_summary.sand_pct, properties_summary.clay_pct, properties_summary.silt_pct
        );
      }

      quality_score = computeQualityScore(properties_summary);

      // ── cache ──
      await admin.from("soilgrids_cache").upsert({
        lat: rlat, lon: rlon,
        response_json, properties_summary, soil_quality_score: quality_score,
        fetched_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 90 * 86400000).toISOString(),
        hit_count: 1,
      }, { onConflict: "lat,lon" });
    }

    // ── write to plot if provided ──
    if (plot_id) {
      await admin.from("farm_plots").update({
        soil_grids_json: properties_summary,
        soil_grids_fetched_at: new Date().toISOString(),
        soil_quality_score: quality_score,
        soil_ph: properties_summary.ph,
        soil_organic_carbon: properties_summary.organic_carbon_g_per_kg,
        soil_nitrogen: properties_summary.nitrogen_g_per_kg,
        soil_sand_pct: properties_summary.sand_pct,
        soil_clay_pct: properties_summary.clay_pct,
        soil_silt_pct: properties_summary.silt_pct,
        soil_texture_class: properties_summary.soil_texture_class,
        soil_cec: properties_summary.cec_cmol_per_kg,
        soil_bulk_density: properties_summary.bulk_density_g_per_cm3,
      }).eq("id", plot_id);
    }

    return new Response(JSON.stringify({
      ok: true,
      properties: properties_summary,
      quality_score,
      cached: !!cached,
      source: "ISRIC SoilGrids v2.0 (250m resolution)",
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e: any) {
    console.error("soilgrids error:", e.message);
    return new Response(JSON.stringify({ ok: false, error: e.message }), {
      status: 400, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
