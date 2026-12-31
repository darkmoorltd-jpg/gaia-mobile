import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(authorization)) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const farmId = typeof body.farm_id === "string" ? body.farm_id : "";
  const plotId = typeof body.plot_id === "string" ? body.plot_id : null;
  const question = typeof body.question === "string"
    ? body.question.trim()
    : "Give me an evidence-based farm status and the most important next actions.";

  if (!/^[0-9a-f-]{36}$/i.test(farmId)) return json({ error: "valid_farm_id_required" }, 400);
  if (plotId && !/^[0-9a-f-]{36}$/i.test(plotId)) return json({ error: "invalid_plot_id" }, 400);
  if (question.length < 3 || question.length > 1800) return json({ error: "question_length_invalid" }, 400);

  // DeepSeek credentials remain exclusively in Render. The caller JWT is forwarded
  // so the Render API can independently verify identity and selected-farm access.
  const apiBase = Deno.env.get("GAIA_API_BASE_URL") ?? "https://gaia-api-xuly.onrender.com";
  try {
    const upstream = await fetch(`${apiBase.replace(/\/$/, "")}/farm-intelligence/reason`, {
      method: "POST",
      headers: {
        "Authorization": authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ farm_id: farmId, plot_id: plotId, question }),
      signal: AbortSignal.timeout(30000),
    });

    const result = await upstream.json().catch(() => ({ error: "invalid_upstream_response" }));
    const status = [400, 401, 403, 404, 429, 502, 503, 504].includes(upstream.status)
      ? upstream.status
      : upstream.ok ? 200 : 502;
    return json(result, status);
  } catch (error) {
    console.error("farm_reasoning_proxy_failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "reasoning_service_unavailable" }, 502);
  }
});
