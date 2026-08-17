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

    const { simulationResultId, title } = await req.json();
    const { data: sim, error } = await supabase
      .from("simulation_results")
      .select("*, scenarios(*, assets(*), facilities(*), weather_snapshots(*)), hazard_zones(*), affected_assets(*, assets(name))")
      .eq("id", simulationResultId).single();
    if (error || !sim) return json({ error: "Simulation result not found" }, 404);

    const sc = Array.isArray(sim.scenarios) ? sim.scenarios[0] : sim.scenarios;
    const facility = Array.isArray(sc?.facilities) ? sc?.facilities[0] : sc?.facilities;
    const asset = Array.isArray(sc?.assets) ? sc?.assets[0] : sc?.assets;
    const weather = Array.isArray(sc?.weather_snapshots) ? sc?.weather_snapshots[0] : sc?.weather_snapshots;

    const content = {
      facility: facility?.name ?? "Refinery Facility",
      incident: sc?.name ?? "Hazard Incident",
      asset: asset?.name ?? "Asset",
      scenarioType: sc?.scenario_type,
      inputConditions: {
        material: sc?.material,
        inventoryKg: sc?.inventory_kg,
        windSpeedMs: weather?.wind_speed_ms,
        windDirectionDeg: weather?.wind_direction_deg,
      },
      assumptions: sc?.assumptions,
      thermalZones: sim.thermal_summary,
      blastZones: sim.blast_summary,
      dispersionZones: sim.dispersion_summary,
      affectedAssets: (sim.affected_assets ?? []).map((a: any) => {
        const ast = Array.isArray(a.assets) ? a.assets[0] : a.assets;
        return { name: ast?.name ?? "Adjacent Unit", exposure: a.exposure_category };
      }),
      estimatedPopulationExposed: sim.estimated_population_exposed,
      overallRisk: sim.overall_risk,
      generatedAt: new Date().toISOString(),
      disclaimer: sim.disclaimer,
    };

    const { data: report, error: reportErr } = await supabase.from("reports").insert({
      simulation_result_id: simulationResultId,
      generated_by: user.id,
      title: title ?? `${content.facility} — ${content.incident} Incident Report`,
      status: "final",
      content_snapshot: content,
    }).select().single();
    if (reportErr) return json({ error: reportErr.message }, 500);

    if (sc?.facility_id) {
      try {
        await supabase.from("activity_events").insert({
          facility_id: sc.facility_id,
          event_type: "report_generated",
          message: `${user.email ?? "Operator"} generated a report for ${content.incident}.`,
          actor_id: user.id,
          related_scenario_id: sim.scenario_id,
        });
      } catch (actErr) {
        console.warn("Activity event insert warning:", actErr);
      }
    }

    return json({ reportId: report.id, content });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
