import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Invalid session" }, 401);

    const { scenarioAId, scenarioBId } = await req.json();
    const [{ data: a, error: aErr }, { data: b, error: bErr }] = await Promise.all([
      supabase.from("scenarios").select("*, facilities(id), simulation_results(*)").eq("id", scenarioAId).single(),
      supabase.from("scenarios").select("*, facilities(id), simulation_results(*)").eq("id", scenarioBId).single(),
    ]);
    if (aErr || bErr || !a || !b) return json({ error: "One or both scenarios not found" }, 404);
    if (a.facility_id !== b.facility_id) return json({ error: "Scenarios belong to different facilities" }, 422);

    const resA = Array.isArray(a.simulation_results) ? a.simulation_results[0] : a.simulation_results;
    const resB = Array.isArray(b.simulation_results) ? b.simulation_results[0] : b.simulation_results;
    const deltas = {
      exposedAssetsCount: null as number | null,
      exposedPopulation: (resB?.estimated_population_exposed ?? 0) - (resA?.estimated_population_exposed ?? 0),
      riskChange: `${resA?.overall_risk ?? "n/a"} → ${resB?.overall_risk ?? "n/a"}`,
    };

    const { data: comparison, error: compErr } = await supabase.from("scenario_comparisons").insert({
      scenario_a_id: scenarioAId,
      scenario_b_id: scenarioBId,
      compared_by: user.id,
      comparison_summary: deltas,
    }).select().single();
    if (compErr) return json({ error: compErr.message }, 500);

    try {
      await supabase.from("activity_events").insert({
        facility_id: a.facility_id,
        event_type: "comparison_created",
        message: `${user.email ?? "Operator"} saved a What-If comparison.`,
        actor_id: user.id,
      });
    } catch (actErr) {
      console.warn("Activity event insert warning:", actErr);
    }

    return json({ comparisonId: comparison.id, deltas });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
