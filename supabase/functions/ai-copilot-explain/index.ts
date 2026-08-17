import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/cors.ts";

const SYSTEM_PROMPT = `You are AgniDrishti Copilot, an emergency decision-support assistant embedded in a hackathon prototype for industrial explosion threat-zone analysis (SIH1308). You do not replace emergency commanders, fire professionals, process safety engineers, or official safety procedures. You only explain and summarize the structured simulation data provided below — never invent radiation values, blast values, coordinates, population figures, emergency instructions, or scientific facts not present in that data. If the user asks something the context doesn't contain, say so plainly and suggest what source or professional would have that answer. Keep responses grounded, concise, and operationally useful under time pressure.`;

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

    const { simulationResultId, question } = await req.json();
    if (!simulationResultId) return json({ error: "simulationResultId is required" }, 400);

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count } = await supabase.from("activity_events").select("id", { count: "exact", head: true })
      .eq("actor_id", user.id).eq("event_type", "simulation_completed").gte("created_at", since);
    if ((count ?? 0) > 20) return json({ error: "Rate limit exceeded, try again shortly" }, 429);

    const { data: simResult, error } = await supabase
      .from("simulation_results")
      .select("*, scenarios(*, assets(*), facilities(name), weather_snapshots(*)), affected_assets(*, assets(name, asset_type))")
      .eq("id", simulationResultId).single();
    if (error || !simResult) return json({ error: "Simulation result not found" }, 404);

    const sc = Array.isArray(simResult.scenarios) ? simResult.scenarios[0] : simResult.scenarios;
    const asset = Array.isArray(sc?.assets) ? sc?.assets[0] : sc?.assets;
    const facility = Array.isArray(sc?.facilities) ? sc?.facilities[0] : sc?.facilities;
    const weather = Array.isArray(sc?.weather_snapshots) ? sc?.weather_snapshots[0] : sc?.weather_snapshots;

    const context = {
      scenario: {
        type: sc?.scenario_type,
        material: sc?.material,
        inventoryKg: sc?.inventory_kg,
        assetName: asset?.name ?? "Target Asset",
        facilityName: facility?.name ?? "Refinery Facility",
      },
      weather: {
        windSpeedMs: weather?.wind_speed_ms,
        windDirectionDeg: weather?.wind_direction_deg,
        stability: weather?.atmospheric_stability,
      },
      thermalZones: simResult.thermal_summary,
      blastZones: simResult.blast_summary,
      dispersionZones: simResult.dispersion_summary,
      affectedAssets: (simResult.affected_assets ?? []).map((a: any) => {
        const ast = Array.isArray(a.assets) ? a.assets[0] : a.assets;
        return {
          name: ast?.name ?? "Adjacent Unit",
          type: ast?.asset_type ?? "equipment",
          exposureCategory: a.exposure_category,
        };
      }),
      estimatedPopulationExposed: simResult.estimated_population_exposed,
      overallRisk: simResult.overall_risk,
    };

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY") || "";
    const model = Deno.env.get("ANTHROPIC_MODEL") || "claude-3-5-sonnet-20241022";
    let answer = "";

    if (!apiKey) {
      // Deterministic structured summary fallback if no LLM key is configured
      let fallbackText = `### AI Copilot Threat-Zone Summary\n\n`;
      fallbackText += `**Facility:** ${context.scenario.facilityName} | **Asset:** ${context.scenario.assetName}\n`;
      fallbackText += `**Incident Type:** ${String(context.scenario.type).replace(/_/g, " ").toUpperCase()} (${context.scenario.material}, ${Number(context.scenario.inventoryKg).toLocaleString()} kg)\n`;
      fallbackText += `**Overall Threat Level:** **${String(context.overallRisk).toUpperCase()}**\n\n`;
      if (context.thermalZones?.length) {
        fallbackText += `**Thermal Hazard Radii:** Max ${Math.max(...context.thermalZones.map((z: any) => z.distanceM ?? 0)).toFixed(0)}m\n`;
      }
      if (context.blastZones?.length) {
        fallbackText += `**Blast Overpressure Radii:** Max ${Math.max(...context.blastZones.map((z: any) => z.distanceM ?? 0)).toFixed(0)}m\n`;
      }
      if (context.affectedAssets?.length) {
        fallbackText += `**Exposed Facility Assets:** ${context.affectedAssets.length} unit(s) in hazard envelope\n`;
      }
      fallbackText += `\n> *Grounded deterministic assessment from physical consequence engine.*`;
      return json({ answer: fallbackText, groundedIn: Object.keys(context) });
    }

    if (apiKey.startsWith("sk-or-")) {
      const openRouterRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `Context (JSON): ${JSON.stringify(context)}\n\nUser question: ${question ?? "Summarize this scenario and what responders should prioritize."}` }
          ],
        }),
      });
      if (!openRouterRes.ok) {
        console.error("OpenRouter error:", await openRouterRes.text());
        return json({ error: "Assistant unavailable" }, 502);
      }
      const data = await openRouterRes.json();
      answer = data.choices?.[0]?.message?.content ?? "No response generated.";
    } else {
      const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: model,
          max_tokens: 500,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: `Context (JSON): ${JSON.stringify(context)}\n\nUser question: ${question ?? "Summarize this scenario and what responders should prioritize."}` }],
        }),
      });
      if (!anthropicRes.ok) {
        console.error("Anthropic error:", await anthropicRes.text());
        return json({ error: "Assistant unavailable" }, 502);
      }
      const data = await anthropicRes.json();
      answer = data.content?.find((b: any) => b.type === "text")?.text ?? "No response generated.";
    }

    const groundedIn = Object.keys(context).filter((k) => {
      const v = (context as any)[k];
      return v && (Array.isArray(v) ? v.length > 0 : true);
    });

    return json({ answer, groundedIn });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
