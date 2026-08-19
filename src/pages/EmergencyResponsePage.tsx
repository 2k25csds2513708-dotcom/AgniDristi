import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { BaseMap } from "../components/map/BaseMap";
import { formatNumber } from "../lib/utils";
import { safeParseLocation, extractCenter } from "../lib/geoparse";
import { AlertOctagon, PhoneCall, Compass, Radio, Navigation, Landmark } from "lucide-react";
import { fetchFacilityGeoContext } from "../lib/geo";

interface DispatchLog {
  time: string;
  msg: string;
  category: "info" | "warning" | "alert";
}

export default function EmergencyResponsePage() {
  const { scenarioId } = useParams<{ scenarioId: string }>();
  const [logs, setLogs] = useState<DispatchLog[]>([]);

  // Queries
  const { data: scenario, isLoading: scLoading } = useQuery({
    queryKey: ["scenario", scenarioId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scenarios")
        .select("*, assets(*), weather_snapshots(*), simulation_results(*)")
        .eq("id", scenarioId)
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

  const { data: geoContext } = useQuery({
    queryKey: ["facility-geo", scenario?.facility_id],
    queryFn: async () => {
      if (!scenario?.facility_id) return null;
      return await fetchFacilityGeoContext(scenario.facility_id);
    },
    enabled: !!scenario?.facility_id,
  });

  // Log ticker simulation
  useEffect(() => {
    if (!scenario) return;

    setLogs([
      { time: "00:00", msg: `CRITICAL ALERT: Emergency protocol initiated for ${scenario.assets?.name} Incident.`, category: "alert" },
      { time: "00:02", msg: `Consequence contours calculated: Incident hazard zone mapped at ${formatNumber(hazardZones?.[0]?.distance_m || 250, 0)}m.`, category: "warning" },
      { time: "00:05", msg: "Facility emergency sirens activated. Evacuation dispatch alerted.", category: "info" },
    ]);

    const timer = setInterval(() => {
      const msgs = [
        "Sector C muster station reporting evacuation complete.",
        "Wind speed holding. Stable atmospheric dispersion model.",
        "Dispatch: Staging Area B online. Medical transport standing by.",
        "Water monitors active on adjacent Horton spheres for cooling.",
      ];
      const randMsg = msgs[Math.floor(Math.random() * msgs.length)];
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLogs((prev) => [...prev, { time: timeStr, msg: randMsg, category: "info" as const }].slice(-8));
    }, 4500);

    return () => clearInterval(timer);
  }, [scenario, hazardZones]);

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

  // Wind math to calculate safe evacuation zones (upwind vs downwind)
  const windDir = scenario.weather_snapshots?.wind_direction_deg || 0;
  const windText =
    windDir >= 337.5 || windDir < 22.5 ? "North" :
    windDir >= 22.5 && windDir < 67.5 ? "North-East" :
    windDir >= 67.5 && windDir < 112.5 ? "East" :
    windDir >= 112.5 && windDir < 157.5 ? "South-East" :
    windDir >= 157.5 && windDir < 202.5 ? "South" :
    windDir >= 202.5 && windDir < 247.5 ? "South-West" :
    windDir >= 247.5 && windDir < 292.5 ? "West" : "North-West";

  return (
    <div className="min-h-screen bg-[#05060b] text-text-primary flex flex-col gap-6 px-8 py-6 w-full relative">
      {/* Tactical Header */}
      <div className="flex justify-between items-center bg-[#150a0c]/60 border border-severity-extreme/30 p-4 rounded-md shadow-md animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-severity-extreme/20 border border-severity-extreme flex items-center justify-center rounded">
            <AlertOctagon className="text-severity-extreme w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold uppercase tracking-wider text-severity-extreme m-0">TACTICAL EMERGENCY CONTROL HUD</h1>
            <p className="text-text-secondary text-[11px] font-mono mt-0.5">ACTIVE EVENT: {scenario.name.toUpperCase()}</p>
          </div>
        </div>
        <Link
          to={`/scenarios/${scenarioId}/results`}
          className="border border-border hover:bg-base text-text-secondary hover:text-text-primary px-4 py-2 rounded text-xs font-semibold uppercase tracking-wider transition-colors"
        >
          Exit Crisis HUD
        </Link>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[500px]">
        {/* Map Panel (8 cols) */}
        <div className="lg:col-span-8 bg-[#090b11] border border-severity-extreme/20 rounded-md overflow-hidden relative flex flex-col h-full">
          <div className="bg-[#12080a] border-b border-severity-extreme/20 px-6 py-3 flex justify-between items-center z-10">
            <div className="flex items-center gap-2">
              <Compass className="text-severity-extreme w-4.5 h-4.5 animate-spin" style={{ animationDuration: '4s' }} />
              <span className="font-display text-xs font-bold text-severity-extreme uppercase tracking-wider">Tactical Geo-Boundary</span>
            </div>
            <div className="font-mono text-[10px] text-text-secondary">
              WIND VECTOR: <span className="font-bold text-accent">{windText} ({windDir}°)</span>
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

        {/* Live Staging & Logs (4 cols) */}
        <div className="lg:col-span-4 bg-[#090b11] border border-severity-extreme/20 rounded-md flex flex-col h-full overflow-hidden">
          <div className="bg-[#12080a] border-b border-severity-extreme/20 px-6 py-4 flex items-center gap-2">
            <Radio className="text-severity-extreme w-4 h-4" />
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Live Response Log</span>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-3 font-mono text-[11px] leading-relaxed">
            {logs.map((log, idx) => (
              <div key={idx} className={`p-2.5 rounded border ${
                log.category === "alert" ? "bg-severity-extreme/15 border-severity-extreme/30 text-severity-extreme" :
                log.category === "warning" ? "bg-severity-high/10 border-severity-high/20 text-severity-high" :
                "bg-surface/50 border-border text-text-primary"
              }`}>
                <span className="text-[9px] text-text-secondary block font-semibold mb-1">{log.time}</span>
                <span>{log.msg}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Emergency muster & staging cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {/* Mustang Points */}
        <div className="bg-[#090b11] border border-border p-6 rounded-md">
          <div className="flex items-center gap-2 mb-3">
            <Landmark className="text-accent w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider">Evacuation Muster Points</h3>
          </div>
          <div className="space-y-3 text-xs">
            {geoContext?.evacuation_points?.map((pt: any) => (
              <div key={pt.id} className="flex justify-between items-center pb-2 border-b border-border/40 last:border-0 last:pb-0">
                <span className="text-text-primary font-semibold">{pt.name}</span>
                <span className="font-mono text-[10px] text-text-secondary bg-[#121c27] border border-border px-2 py-0.5 rounded">
                  CAPACITY: {pt.capacity_people || "250"}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Tactical Staging Directions */}
        <div className="bg-[#090b11] border border-border p-6 rounded-md">
          <div className="flex items-center gap-2 mb-3">
            <Navigation className="text-severity-high w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider">Muster Staging Strategy</h3>
          </div>
          <p className="text-xs text-text-secondary leading-relaxed">
            Wind is blowing from <span className="text-accent font-semibold">{windText}</span>.
            Responders should utilize the <span className="text-operational font-bold">"Preferred approach corridor under the current modeled scenario"</span> from the upwind sector.
            Any personnel or assets within the computed downwind plume are <span className="text-severity-extreme font-bold">"Potentially exposed to modeled consequence"</span> and must evacuate immediately.
          </p>
        </div>

        {/* Emergency Dispatch List */}
        <div className="bg-[#090b11] border border-border p-6 rounded-md">
          <div className="flex items-center gap-2 mb-3">
            <PhoneCall className="text-severity-extreme w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-text-primary uppercase tracking-wider">Emergency Outpost Contacts</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-text-secondary">Incident Commander</span>
              <span className="font-mono text-severity-extreme font-bold">+91 22 555-0100</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-text-secondary">Sector A Muster Leader</span>
              <span className="font-mono text-severity-extreme font-bold">+91 22 555-0155</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-text-secondary">NDRF Emergency Dispatch</span>
              <span className="font-mono text-severity-extreme font-bold">+91 22 555-0101</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
