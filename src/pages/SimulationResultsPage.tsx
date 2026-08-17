import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { BaseMap } from "../components/map/BaseMap";
import { formatNumber } from "../lib/utils";
import { safeParseLocation, extractCenter } from "../lib/geoparse";
import { ShieldAlert, FileText, Send, RefreshCw, ShieldCheck } from "lucide-react";
import { fetchFacilityGeoContext } from "../lib/geo";
import { explainSimulationClientSide, generateReportClientSide } from "../lib/simulationRunner";

interface ChatMessage {
  sender: "user" | "copilot";
  text: string;
}

export default function SimulationResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [question, setQuestion] = useState("");
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);

  // Queries
  const { data: scenario, isLoading: scLoading } = useQuery({
    queryKey: ["scenario", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scenarios")
        .select("*, assets(*), weather_snapshots(*), simulation_results(*)")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const simResult = scenario?.simulation_results?.[0];

  const { data: hazardZones } = useQuery({
    queryKey: ["hazard-zones", simResult?.id],
    queryFn: async () => {
      if (!simResult?.id) return [];
      const { data, error } = await supabase.from("hazard_zones").select("*").eq("simulation_result_id", simResult.id);
      if (error) throw error;
      return data || [];
    },
    enabled: !!simResult?.id,
  });

  const { data: affectedAssets } = useQuery({
    queryKey: ["affected-assets", simResult?.id],
    queryFn: async () => {
      if (!simResult?.id) return [];
      const { data, error } = await supabase.from("affected_assets").select("*, assets(*)").eq("simulation_result_id", simResult.id);
      if (error) throw error;
      return data || [];
    },
    enabled: !!simResult?.id,
  });

  const { data: geoContext } = useQuery({
    queryKey: ["facility-geo", scenario?.facility_id],
    queryFn: async () => {
      if (!scenario?.facility_id) return null;
      return await fetchFacilityGeoContext(scenario.facility_id);
    },
    enabled: !!scenario?.facility_id,
  });

  async function handleSendQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim() || !simResult?.id) return;

    const userText = question;
    setQuestion("");
    setChatLog((prev) => [...prev, { sender: "user", text: userText }]);
    setChatLoading(true);

    try {
      try {
        const { data, error } = await supabase.functions.invoke("ai-copilot-explain", {
          body: { simulationResultId: simResult.id, question: userText },
        });
        if (error || !data) throw error || new Error("Edge function unavailable");
        setChatLog((prev) => [...prev, { sender: "copilot", text: data.answer }]);
      } catch {
        const { answer } = await explainSimulationClientSide(simResult.id, userText);
        setChatLog((prev) => [...prev, { sender: "copilot", text: answer }]);
      }
    } catch (err: any) {
      console.error(err);
      setChatLog((prev) => [...prev, { sender: "copilot", text: "Error connecting to AI Copilot engine." }]);
    } finally {
      setChatLoading(false);
    }
  }

  async function handleGenerateReport() {
    if (!simResult?.id) return;
    setReportLoading(true);
    try {
      let reportId = "";
      try {
        const { data, error } = await supabase.functions.invoke("generate-report", {
          body: { simulationResultId: simResult.id },
        });
        if (error || !data) throw error || new Error("Edge function unavailable");
        reportId = data.reportId;
      } catch {
        const res = await generateReportClientSide(simResult.id);
        reportId = res.reportId;
      }
      alert(`Safety Report generated successfully! Report ID: ${reportId}`);
    } catch (err: any) {
      console.error(err);
      alert("Could not generate incident report.");
    } finally {
      setReportLoading(false);
    }
  }

  if (scLoading || !scenario || !simResult) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-[500px] bg-surface animate-pulse rounded-md border border-border" />
          <div className="lg:col-span-4 h-[500px] bg-surface animate-pulse rounded-md border border-border" />
        </div>
      </div>
    );
  }

  // Parse location coordinate
  const assetGeojson = safeParseLocation(scenario.assets?.location);
  const assetCenter: [number, number] = extractCenter(scenario.assets?.location);

  const assetMarkers = scenario.assets ? [{
    ...scenario.assets,
    geojson: assetGeojson,
  }] : [];

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-severity-extreme bg-severity-extreme/15 border border-severity-extreme/20 px-2 py-0.5 rounded uppercase tracking-wider font-semibold">Modeling Output</span>
            <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">{scenario.name}</h1>
          </div>
          <p className="text-text-secondary text-xs mt-1">Consequence calculations derived via deterministic physics engines</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleGenerateReport}
            disabled={reportLoading}
            className="flex items-center gap-2 bg-surface hover:bg-base border border-border text-text-secondary hover:text-text-primary px-4 py-2.5 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-accent" />
            {reportLoading ? "Generating..." : "Save PDF Report"}
          </button>
          <Link
            to={`/emergency/${id}`}
            className="bg-severity-extreme hover:bg-severity-extreme/80 text-white font-semibold uppercase tracking-wider px-5 py-2.5 rounded-md text-xs transition-all shadow-[0_0_12px_#ef4444]"
          >
            ACTIVATE EMERGENCY HUD
          </Link>
        </div>
      </div>

      {/* Main Results Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[520px]">
        {/* Map View (8 cols) */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md overflow-hidden relative flex flex-col h-full">
          <div className="bg-base border-b border-border px-6 py-3 flex items-center justify-between z-10">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-accent text-[20px]">radar</span>
              <span className="font-display text-xs font-semibold text-text-primary uppercase tracking-wider">Hazard threat-zones</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px] text-text-secondary">
              <span className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-severity-extreme opacity-80" /> LETHAL</span>
              <span className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-severity-high opacity-80" /> SEVERE</span>
              <span className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-severity-moderate opacity-80" /> MARGINAL</span>
            </div>
          </div>
          <div className="flex-1 relative">
            <BaseMap
              center={assetCenter}
              zoom={15}
              assetMarkers={assetMarkers}
              hazardZones={hazardZones || []}
              criticalInfrastructure={geoContext?.critical_infrastructure}
              evacuationPoints={geoContext?.evacuation_points}
              accessRoutes={geoContext?.access_routes}
            />
          </div>
        </div>

        {/* AI copilot explain panel (4 cols) */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md flex flex-col h-full overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4 flex items-center gap-2">
            <ShieldAlert className="text-accent w-4.5 h-4.5" />
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">AI Emergency Copilot</span>
          </div>

          {/* Chat log list */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {chatLog.length === 0 ? (
              <div className="text-text-secondary text-xs leading-relaxed space-y-3">
                <p>Hello! I am your AI Emergency Copilot, trained on standard CCPS safety guidelines.</p>
                <p>I have digested this modeling output. You can query me on:</p>
                <ul className="list-disc pl-4 space-y-1 font-mono text-[11px]">
                  <li>Recommended boundary limits</li>
                  <li>Evacuation staging directions</li>
                  <li>Critical asset domino hazards</li>
                </ul>
              </div>
            ) : (
              chatLog.map((chat, idx) => (
                <div key={idx} className={`flex flex-col ${chat.sender === "user" ? "items-end" : "items-start"}`}>
                  <span className="font-mono text-[9px] text-text-secondary mb-1 uppercase tracking-wider">
                    {chat.sender === "user" ? "You" : "Copilot"}
                  </span>
                  <div className={`p-3 rounded-md text-xs leading-relaxed max-w-[85%] ${
                    chat.sender === "user"
                      ? "bg-accent/15 border border-accent/20 text-text-primary"
                      : "bg-base border border-border text-text-primary"
                  }`}>
                    {chat.text}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="flex items-center gap-2 text-text-secondary font-mono text-[11px]">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-accent" />
                <span>Copilot is analyzing threat boundaries...</span>
              </div>
            )}
          </div>
          
          <div className="px-6 py-2 bg-base border-t border-border/40 text-[9px] text-text-secondary leading-relaxed italic">
            AI-generated explanation of modeled data — not a substitute for professional emergency judgment
          </div>

          {/* Chat Form */}
          <form onSubmit={handleSendQuestion} className="p-4 bg-base border-t border-border flex gap-2">
            <input
              type="text"
              placeholder="Ask copilot about threat boundaries..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="flex-grow bg-surface border border-border rounded px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={chatLoading}
              className="bg-accent hover:bg-accent/80 text-base-bg p-2 rounded flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4 text-base" />
            </button>
          </form>
        </div>
      </div>

      {/* Bottom Summary & Domino Analysis Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* Threat-zone distances cards */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md p-6">
          <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider mb-4">Calculated Impact Limits</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {hazardZones && hazardZones.map((z) => (
              <div key={z.id} className="bg-base border border-border rounded p-4 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[9px] uppercase tracking-wider text-text-secondary">{z.zone_type.replace(/_/g, " ")}</span>
                  <div className="font-display text-lg font-bold text-text-primary uppercase tracking-wider mt-1">{z.label}</div>
                </div>
                <div className="mt-4 pt-3 border-t border-border/40 flex justify-between items-baseline">
                  <span className="text-[10px] text-text-secondary">Radius Limit:</span>
                  <span className="font-mono text-base font-bold text-accent tabular-nums">{formatNumber(z.distance_m, 0)} m</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Domino / Exposure Asset list */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="text-severity-high w-4.5 h-4.5" />
            <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider">Asset Domino Exposure</h3>
          </div>
          <div className="space-y-3 overflow-y-auto max-h-48">
            {affectedAssets && affectedAssets.length > 0 ? (
              affectedAssets.map((aff) => (
                <div key={aff.id} className="pb-2.5 border-b border-border/40 last:border-0 last:pb-0">
                  <div className="flex justify-between items-center text-xs">
                    <Link to={`/assets/${aff.assets.id}`} className="font-semibold text-text-primary hover:text-accent hover:underline">
                      {aff.assets.name}
                    </Link>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase ${
                      aff.exposure_category === "extreme" ? "bg-severity-extreme/15 text-severity-extreme border border-severity-extreme/20" :
                      aff.exposure_category === "high" ? "bg-severity-high/15 text-severity-high border border-severity-high/20" :
                      "bg-severity-moderate/15 text-severity-moderate border border-severity-moderate/20"
                    }`}>
                      {aff.exposure_category} Risk
                    </span>
                  </div>
                  <span className="text-[10px] text-text-secondary mt-1 block">
                    Potentially exposed to modeled consequence.
                  </span>
                </div>
              ))
            ) : (
              <div className="text-center py-6 text-text-secondary text-xs flex flex-col items-center gap-1.5">
                <ShieldCheck className="w-8 h-8 text-operational opacity-80" />
                <span>No surrounding assets fall within the calculated hazard radius.</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
