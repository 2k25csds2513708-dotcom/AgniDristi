import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { useRealtimeChannel } from "../lib/realtime";
import { Link } from "react-router-dom";
import { AlertTriangle, Factory, ShieldAlert, Zap, History, CloudSun, Wind, Thermometer } from "lucide-react";
import { BaseMap } from "../components/map/BaseMap";
import { fetchFacilityGeoContext } from "../lib/geo";
import { extractCenter } from "../lib/geoparse";
import { useFacilityStore } from "../store/facilityStore";

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const [liveEvents, setLiveEvents] = useState<any[]>([]);

  // Queries
  const { data: facilityCount } = useQuery({
    queryKey: ["facilities", "count"],
    queryFn: async () => {
      const { count } = await supabase.from("facilities").select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: warningAssetCount } = useQuery({
    queryKey: ["assets", "high-risk-count"],
    queryFn: async () => {
      const { count } = await supabase.from("assets").select("*", { count: "exact", head: true }).in("status", ["warning", "critical"]);
      return count || 0;
    },
  });

  const { data: activeScenarioCount } = useQuery({
    queryKey: ["scenarios", "active"],
    queryFn: async () => {
      const { count } = await supabase.from("scenarios").select("*", { count: "exact", head: true }).in("status", ["draft", "running"]);
      return count || 0;
    },
  });

  const { data: totalAssetCount } = useQuery({
    queryKey: ["assets", "total-count"],
    queryFn: async () => {
      const { count } = await supabase.from("assets").select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: recentScenarios } = useQuery({
    queryKey: ["scenarios", "recent"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scenarios")
        .select("*, facilities(name), assets(name), simulation_results(overall_risk)")
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: riskDistribution } = useQuery({
    queryKey: ["simulation_results", "risk-dist"],
    queryFn: async () => {
      const { data, error } = await supabase.from("simulation_results").select("overall_risk");
      if (error) throw error;
      const dist = { low: 0, moderate: 0, high: 0, extreme: 0 };
      data.forEach((r) => {
        if (r.overall_risk in dist) {
          dist[r.overall_risk as keyof typeof dist]++;
        }
      });
      return [
        { name: "Low", value: dist.low, color: "#4FA3D1" },
        { name: "Mod", value: dist.moderate, color: "#E8C547" },
        { name: "High", value: dist.high, color: "#D98A1F" },
        { name: "Ext", value: dist.extreme, color: "#E5484D" },
      ];
    },
  });

  // Realtime hook for live activity feed
  useRealtimeChannel("dashboard-activity", "activity_events", "", (payload) => {
    if (payload.eventType === "INSERT") {
      setLiveEvents((prev) => [payload.new, ...prev].slice(0, 10));
      queryClient.invalidateQueries({ queryKey: ["scenarios", "recent"] });
      queryClient.invalidateQueries({ queryKey: ["scenarios", "active"] });
      queryClient.invalidateQueries({ queryKey: ["assets", "high-risk-count"] });
    }
  });

  // Initial load of events
  useEffect(() => {
    supabase
      .from("activity_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (data) setLiveEvents(data);
      });
  }, []);

  // Weather state
  const [weather, setWeather] = useState<{temp: number; windSpeed: number; windDir: number; desc: string} | null>(null);
  const { activeFacilityId } = useFacilityStore();

  // Fetch facilities list
  const { data: facilities } = useQuery({
    queryKey: ["facilities", "list"],
    queryFn: async () => {
      const { data } = await supabase.from("facilities").select("*");
      return data || [];
    },
  });

  const activeFacility = facilities?.find((f) => f.id === activeFacilityId) || facilities?.[0];

  const { data: geoContext } = useQuery({
    queryKey: ["facility-geo", activeFacility?.id],
    queryFn: async () => {
      if (!activeFacility?.id) return null;
      return await fetchFacilityGeoContext(activeFacility.id);
    },
    enabled: !!activeFacility?.id,
  });

  const mapCenter = extractCenter(activeFacility?.location, [26.8467, 80.9462]);

  // Fetch weather for the active facility
  useEffect(() => {
    if (!activeFacility?.location) return;
    const geo = extractCenter(activeFacility.location);
    const [lat, lng] = geo;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,wind_speed_10m,wind_direction_10m,weather_code`)
      .then(res => res.json())
      .then(data => {
        if (data.current) {
          const codes: Record<number, string> = {0:'Clear',1:'Mostly Clear',2:'Partly Cloudy',3:'Overcast',45:'Foggy',48:'Rime Fog',51:'Light Drizzle',53:'Drizzle',55:'Heavy Drizzle',61:'Light Rain',63:'Rain',65:'Heavy Rain',71:'Light Snow',73:'Snow',75:'Heavy Snow',80:'Rain Showers',81:'Mod Showers',82:'Heavy Showers',95:'Thunderstorm',96:'T-Storm w/ Hail',99:'Heavy T-Storm'};
          setWeather({
            temp: Math.round(data.current.temperature_2m),
            windSpeed: Number((data.current.wind_speed_10m / 3.6).toFixed(1)),
            windDir: Math.round(data.current.wind_direction_10m),
            desc: codes[data.current.weather_code] || 'Unknown',
          });
        }
      })
      .catch(() => {});
  }, [activeFacility?.location]);

  const assetsForMap = geoContext?.assets || [];

  return (
    <div className="flex flex-col gap-6 px-8 py-6 w-full">
      {/* Stat Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Card 1 */}
        <div className="bg-surface relative overflow-hidden rounded-md border border-border border-l-2 border-l-accent p-6 flex flex-col justify-between h-36">
          <div className="flex justify-between items-start">
            <span className="font-label-caps text-xs text-text-secondary uppercase tracking-wider">Total Facilities</span>
            <Factory className="text-accent w-5 h-5 opacity-80" />
          </div>
          <div>
            <div className="font-display text-4xl font-bold text-text-primary tabular-nums">{facilityCount ?? 0}</div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-accent mt-1">
              <div className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
              <span>ALL ONLINE</span>
            </div>
          </div>
        </div>

        {/* Card 2 */}
        <div className="bg-surface relative overflow-hidden rounded-md border border-border border-l-2 border-l-severity-high p-6 flex flex-col justify-between h-36">
          <div className="flex justify-between items-start">
            <span className="font-label-caps text-xs text-text-secondary uppercase tracking-wider">Hazardous Assets</span>
            <ShieldAlert className="text-severity-high w-5 h-5 opacity-80" />
          </div>
          <div>
            <div className="font-display text-4xl font-bold text-text-primary tabular-nums">{totalAssetCount ?? 0}</div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-severity-high mt-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{warningAssetCount ?? 0} AT RISK</span>
            </div>
          </div>
        </div>

        {/* Card 3 */}
        <div className="bg-surface relative overflow-hidden rounded-md border border-border border-l-2 border-l-severity-low p-6 flex flex-col justify-between h-36">
          <div className="flex justify-between items-start">
            <span className="font-label-caps text-xs text-text-secondary uppercase tracking-wider">Active Scenarios</span>
            <Zap className="text-severity-low w-5 h-5 opacity-80" />
          </div>
          <div>
            <div className="font-display text-4xl font-bold text-text-primary tabular-nums">{(activeScenarioCount ?? 0).toString().padStart(2, "0")}</div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-severity-low mt-1">
              <div className="w-1.5 h-1.5 rounded-full bg-severity-low animate-pulse" />
              <span>ACTIVE SCANNING</span>
            </div>
          </div>
        </div>

        {/* Card 4 */}
        <div className="bg-surface relative overflow-hidden rounded-md border border-border border-l-2 border-l-severity-extreme p-6 flex flex-col justify-between h-36">
          <div className="flex justify-between items-start">
            <span className="font-label-caps text-xs text-severity-extreme uppercase tracking-wider">System Alerts</span>
            <AlertTriangle className="text-severity-extreme w-5 h-5" />
          </div>
          <div>
            <div className="font-display text-4xl font-bold text-severity-extreme tabular-nums">03</div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-text-primary mt-1">
              <span>ACTION REQUIRED</span>
            </div>
          </div>
        </div>
      </section>

      {/* Weather Widget Row */}
      {weather && (
        <section className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="bg-surface border border-border rounded-md p-4 flex items-center gap-4">
            <CloudSun className="text-accent w-6 h-6" />
            <div>
              <span className="font-mono text-[10px] text-text-secondary uppercase tracking-wider block">Conditions</span>
              <span className="font-display text-sm font-bold text-text-primary">{weather.desc}</span>
            </div>
          </div>
          <div className="bg-surface border border-border rounded-md p-4 flex items-center gap-4">
            <Thermometer className="text-severity-high w-6 h-6" />
            <div>
              <span className="font-mono text-[10px] text-text-secondary uppercase tracking-wider block">Temperature</span>
              <span className="font-display text-sm font-bold text-text-primary">{weather.temp}°C</span>
            </div>
          </div>
          <div className="bg-surface border border-border rounded-md p-4 flex items-center gap-4">
            <Wind className="text-severity-low w-6 h-6" />
            <div>
              <span className="font-mono text-[10px] text-text-secondary uppercase tracking-wider block">Wind Speed</span>
              <span className="font-display text-sm font-bold text-text-primary">{weather.windSpeed} m/s</span>
            </div>
          </div>
          <div className="bg-surface border border-border rounded-md p-4 flex items-center gap-4">
            <span className="material-symbols-outlined text-accent text-[24px]">explore</span>
            <div>
              <span className="font-mono text-[10px] text-text-secondary uppercase tracking-wider block">Wind Direction</span>
              <span className="font-display text-sm font-bold text-text-primary">{weather.windDir}° from N</span>
            </div>
          </div>
        </section>
      )}

      {/* Main Grid: Telemetry & Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[500px]">
        {/* Map Panel (8 cols) */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md flex flex-col relative overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4 flex justify-between items-center z-10">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-text-secondary text-[20px]">satellite_alt</span>
              <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Live Facility Telemetry</span>
            </div>
            <div className="flex items-center gap-2">
              {activeFacility && (
                <Link to={`/facilities/${activeFacility.id}`} className="bg-border hover:bg-border/80 text-text-primary px-3 py-1 rounded text-xs transition-colors">
                  OPEN COMMAND GIS
                </Link>
              )}
            </div>
          </div>
          <div className="flex-1 relative">
            <BaseMap
              center={mapCenter}
              zoom={15}
              assetMarkers={assetsForMap}
              criticalInfrastructure={geoContext?.critical_infrastructure}
              evacuationPoints={geoContext?.evacuation_points}
              accessRoutes={geoContext?.access_routes}
            />
          </div>
        </div>

        {/* Risk Distribution Chart */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md flex flex-col overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4">
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Asset Risk Matrix</span>
          </div>
          <div className="p-6 flex-1 flex flex-col items-center justify-center relative">
            <div className="w-48 h-48 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskDistribution || [
                      { name: "Low", value: 1, color: "#4FA3D1" },
                      { name: "Mod", value: 0, color: "#E8C547" },
                      { name: "High", value: 0, color: "#D98A1F" },
                      { name: "Ext", value: 0, color: "#E5484D" },
                    ]}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {(riskDistribution || []).map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-3xl font-bold text-text-primary leading-none tabular-nums">{totalAssetCount ?? 0}</span>
                <span className="font-label-caps text-[9px] text-text-secondary tracking-widest mt-1">MONITORED</span>
              </div>
            </div>

            <div className="w-full mt-6 grid grid-cols-2 gap-y-2 gap-x-4">
              {(riskDistribution || []).map((entry) => (
                <div key={entry.name} className="flex items-center gap-2 text-xs">
                  <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: entry.color }} />
                  <span className="text-text-secondary flex-1">{entry.name}</span>
                  <span className="font-mono text-text-primary tabular-nums font-semibold">{entry.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Section: Recent Simulations & Live Events */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* Recent simulations */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <History className="text-text-secondary w-4 h-4" />
              <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Simulation History</span>
            </div>
            <Link to="/scenarios" className="text-accent hover:underline text-xs font-semibold uppercase tracking-wider">
              View All
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-base/50 text-text-secondary font-mono text-[10px] uppercase tracking-wider border-b border-border">
                  <th className="px-6 py-3 font-medium">Scenario Name</th>
                  <th className="px-6 py-3 font-medium">Asset</th>
                  <th className="px-6 py-3 font-medium">Type</th>
                  <th className="px-6 py-3 font-medium text-center">Risk</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="font-body text-xs text-text-primary divide-y divide-border">
                {recentScenarios && recentScenarios.length > 0 ? (
                  recentScenarios.map((sc) => (
                    <tr key={sc.id} className="hover:bg-base/30 transition-colors">
                      <td className="px-6 py-4 font-semibold text-text-primary">
                        <Link to={`/scenarios/${sc.id}/results`} className="hover:text-accent">
                          {sc.name}
                        </Link>
                      </td>
                      <td className="px-6 py-4 text-text-secondary">{sc.assets?.name}</td>
                      <td className="px-6 py-4 font-mono text-[11px] uppercase text-text-secondary">{sc.scenario_type.replace(/_/g, " ")}</td>
                      <td className="px-6 py-4 text-center">
                        {sc.simulation_results?.[0]?.overall_risk ? (
                          <span className={`inline-block w-2.5 h-2.5 rounded-full`} style={{
                            backgroundColor:
                              sc.simulation_results[0].overall_risk === "extreme" ? "#E5484D" :
                              sc.simulation_results[0].overall_risk === "high" ? "#D98A1F" :
                              sc.simulation_results[0].overall_risk === "moderate" ? "#E8C547" : "#4FA3D1"
                          }} title={sc.simulation_results[0].overall_risk.toUpperCase()} />
                        ) : (
                          <span className="text-text-secondary">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4 uppercase">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold ${
                          sc.status === "completed" ? "bg-operational/15 text-operational border border-operational/20" :
                          sc.status === "running" ? "bg-accent/15 text-accent border border-accent/20 animate-pulse" :
                          "bg-border text-text-secondary border border-border"
                        }`}>
                          {sc.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-text-secondary">
                      No simulations run yet. Click "Scenario Lab" to start a threat-zone calculation.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live events */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md overflow-hidden flex flex-col h-[340px]">
          <div className="bg-base border-b border-border px-6 py-4">
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Live Log Feed</span>
          </div>
          <div className="flex-1 overflow-y-auto p-6 space-y-4 font-mono text-[11px]">
            {liveEvents.length > 0 ? (
              liveEvents.map((evt) => (
                <div key={evt.id} className="flex gap-3 leading-relaxed border-b border-border/20 pb-3 last:border-0 last:pb-0">
                  <span className="text-text-secondary flex-shrink-0">
                    {new Date(evt.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className="text-text-primary">{evt.message}</span>
                </div>
              ))
            ) : (
              <div className="text-text-secondary text-center py-12">
                Listening for incident activity events...
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
