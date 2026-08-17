import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { Link } from "react-router-dom";
import { formatNumber } from "../lib/utils";
import { History } from "lucide-react";

export default function ScenarioHistoryPage() {
  const { data: scenarios, isLoading } = useQuery({
    queryKey: ["scenarios", "history-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scenarios")
        .select("*, facilities(name), assets(name), simulation_results(overall_risk)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="h-64 bg-surface animate-pulse rounded-md border border-border" />
      </div>
    );
  }

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">Consequence Modeling History</h1>
        <p className="text-text-secondary text-xs mt-1">Audit log of all calculated threat-zone profiles and simulation events</p>
      </div>

      {/* History table */}
      <section className="bg-surface border border-border rounded-md overflow-hidden mb-6">
        <div className="bg-base border-b border-border px-6 py-4 flex items-center gap-2">
          <History className="text-text-secondary w-4 h-4" />
          <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider font-semibold">Incident Sim Log</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-base/50 text-text-secondary font-mono text-[10px] uppercase tracking-wider border-b border-border">
                <th className="px-6 py-3 font-medium">Scenario Name</th>
                <th className="px-6 py-3 font-medium">Facility</th>
                <th className="px-6 py-3 font-medium">Asset</th>
                <th className="px-6 py-3 font-medium">Scenario Model</th>
                <th className="px-6 py-3 font-medium">Inventory (kg)</th>
                <th className="px-6 py-3 font-medium text-center">Threat Risk</th>
                <th className="px-6 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="font-body text-xs text-text-primary divide-y divide-border">
              {scenarios && scenarios.length > 0 ? (
                scenarios.map((sc) => (
                  <tr key={sc.id} className="hover:bg-base/30 transition-colors">
                    <td className="px-6 py-4 font-semibold text-text-primary">
                      <Link to={`/scenarios/${sc.id}/results`} className="hover:text-accent">
                        {sc.name}
                      </Link>
                    </td>
                    <td className="px-6 py-4 text-text-secondary">{sc.facilities?.name}</td>
                    <td className="px-6 py-4 text-text-secondary">{sc.assets?.name}</td>
                    <td className="px-6 py-4 font-mono text-[11px] uppercase text-text-secondary">{sc.scenario_type.replace(/_/g, " ")}</td>
                    <td className="px-6 py-4 font-mono text-[11px] tabular-nums">{formatNumber(sc.inventory_kg, 0)} kg</td>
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
                  <td colSpan={7} className="text-center py-8 text-text-secondary">
                    No scenarios modeled in this facility deployment.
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
