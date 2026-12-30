import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Phone-based Supabase Auth sign-in is intentionally disabled in GAIA.
// Agent-assisted Phase 1 therefore creates a pending identity intake, not an Auth user.
// The farmer creates their own account, completes GAIA's verified-phone workflow,
// and claims the intake through identity_farmer_claim_agent_assisted_intake().
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    }});
  }
  return new Response(JSON.stringify({
    error: "AGENT_ACCOUNT_CREATION_DISABLED",
    message: "Farmers must create their own GAIA account and claim the Agent-assisted Phase 1 intake after verifying their Nigerian phone number.",
  }), { status: 410, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
});
