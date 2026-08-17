import { useParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { useRealtimeChannel } from "../lib/realtime";
import { BaseMap } from "../components/map/BaseMap";
import { formatNumber } from "../lib/utils";
import { safeParseLocation, extractCenter } from "../lib/geoparse";
import { Cpu, History } from "lucide-react";

export default function AssetDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  // Queries
  const { data: asset, isLoading } = useQuery({
    queryKey: ["asset", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("assets").select("*, facilities(*)").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: connections } = useQuery({
    queryKey: ["asset-connections", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_connections")
        .select("*, asset_id_a(*), asset_id_b(*)")
        .or(`asset_id_a.eq.${id},asset_id_b.eq.${id}`);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: history } = useQuery({
    queryKey: ["asset-scenario-history", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scenarios")
        .select("*, simulation_results(overall_risk)")
        .eq("asset_id", id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  // Realtime hook to update asset live on status changes
  useRealtimeChannel("asset-details-status", "assets", `id=eq.${id}`, (payload) => {
    if (payload.eventType === "UPDATE") {
      queryClient.invalidateQueries({ queryKey: ["asset", id] });
    }
  });

  if (isLoading || !asset) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-[400px] bg-surface animate-pulse rounded-md border border-border" />
          <div className="lg:col-span-4 h-[400px] bg-surface animate-pulse rounded-md border border-border" />
        </div>
      </div>
    );
  }

  // Parse location coordinate
  const assetGeojson = safeParseLocation(asset.location);
  const assetCenter: [number, number] = extractCenter(asset.location);

  const assetMarkers = [
    {
      ...asset,
      geojson: assetGeojson,
    },
  ];

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono bg-base px-2 py-0.5 border border-border rounded">{asset.asset_code}</span>
            <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">{asset.name}</h1>
          </div>
          <p className="text-text-secondary text-xs mt-1">Facility: {asset.facilities?.name}</p>
        </div>
        <Link
          to={`/scenarios/new`}
          className="bg-accent hover:bg-accent/80 text-base font-semibold uppercase tracking-wider px-4 py-2.5 rounded-md transition-all text-xs"
        >
          Model Consequence Scenario
        </Link>
      </div>

      {/* Main Grid: Map & Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Map Panel (8 cols) */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md overflow-hidden relative flex flex-col h-[400px]">
          <div className="bg-base border-b border-border px-6 py-3 flex items-center gap-2 z-10">
            <Cpu className="text-accent w-4 h-4" />
            <span className="font-display text-xs font-semibold text-text-primary uppercase tracking-wider">Asset Spatial View</span>
          </div>
          <div className="flex-1 relative">
            <BaseMap center={assetCenter} zoom={16} assetMarkers={assetMarkers} />
          </div>
        </div>

        {/* Telemetry/Info panel (4 cols) */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md flex flex-col h-[400px] overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4">
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Asset Status</span>
          </div>
          <div className="p-6 flex-grow overflow-y-auto space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-border/50">
              <span className="text-xs text-text-secondary">Current Threat Rating</span>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase ${
                asset.status === "normal" ? "bg-operational/15 text-operational border border-operational/20" :
                asset.status === "warning" ? "bg-severity-high/15 text-severity-high border border-severity-high/20" :
                "bg-severity-extreme/15 text-severity-extreme border border-severity-extreme/20 animate-pulse"
              }`}>
                {asset.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Capacity</span>
                <span className="block text-sm font-bold text-text-primary font-mono mt-0.5">
                  {asset.capacity_value ? `${formatNumber(asset.capacity_value, 0)} ${asset.capacity_unit}` : "N/A"}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Flammable Material</span>
                <span className="block text-sm font-bold text-text-primary mt-0.5">{asset.material}</span>
              </div>
            </div>

            {/* Connected assets */}
            <div className="pt-4 border-t border-border/50">
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono mb-2 block">Direct Asset Connections</span>
              <div className="space-y-2">
                {connections && connections.length > 0 ? (
                  connections.map((c) => {
                    const other = c.asset_id_a.id === id ? c.asset_id_b : c.asset_id_a;
                    return (
                      <div key={c.id} className="flex justify-between items-center text-xs">
                        <Link to={`/assets/${other.id}`} className="text-text-primary hover:text-accent font-medium hover:underline">
                          {other.name}
                        </Link>
                        <span className="font-mono text-text-secondary text-[9px] uppercase px-1.5 py-0.5 bg-base border border-border rounded">
                          {c.connection_type || "pipeline"}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <span className="text-xs text-text-secondary italic">No connections defined.</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scenario History for this asset */}
      <section className="bg-surface border border-border rounded-md overflow-hidden mb-6">
        <div className="bg-base border-b border-border px-6 py-4 flex items-center gap-2">
          <History className="text-text-secondary w-4 h-4" />
          <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Asset Scenario History</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-base/50 text-text-secondary font-mono text-[10px] uppercase tracking-wider border-b border-border">
                <th className="px-6 py-3 font-medium">Scenario</th>
                <th className="px-6 py-3 font-medium">Scenario Type</th>
                <th className="px-6 py-3 font-medium">Inventory</th>
                <th className="px-6 py-3 font-medium text-center">Threat Risk</th>
                <th className="px-6 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="font-body text-xs text-text-primary divide-y divide-border">
              {history && history.length > 0 ? (
                history.map((sc) => (
                  <tr key={sc.id} className="hover:bg-base/30 transition-colors">
                    <td className="px-6 py-4 font-semibold">
                      <Link to={`/scenarios/${sc.id}/results`} className="hover:text-accent">
                        {sc.name}
                      </Link>
                    </td>
                    <td className="px-6 py-4 font-mono text-[11px] uppercase text-text-secondary">{sc.scenario_type.replace(/_/g, " ")}</td>
                    <td className="px-6 py-4 font-mono text-[11px] tabular-nums">{formatNumber(sc.inventory_kg, 0)} kg</td>
                    <td className="px-6 py-4 text-center">
                      {sc.simulation_results?.[0]?.overall_risk ? (
                        <span className={`inline-block w-2.5 h-2.5 rounded-full`} style={{
                          backgroundColor:
                            sc.simulation_results[0].overall_risk === "extreme" ? "#E5484D" :
                            sc.simulation_results[0].overall_risk === "high" ? "#D98A1F" :
                            sc.simulation_results[0].overall_risk === "moderate" ? "#E8C547" : "#4FA3D1"
                        }} />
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
                    No scenarios modeled for this asset.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
