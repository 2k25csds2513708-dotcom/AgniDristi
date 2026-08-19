import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { Link } from "react-router-dom";
import { Factory, Activity } from "lucide-react";

export default function FacilityExplorerPage() {
  const { data: facilities, isLoading } = useQuery({
    queryKey: ["facilities", "list-detailed"],
    queryFn: async () => {
      const { data, error } = await supabase.from("facilities").select("*, assets(count)");
      if (error) throw error;
      return data || [];
    },
  });

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-surface animate-pulse rounded-md border border-border" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">Industrial Facilities</h1>
          <p className="text-text-secondary text-xs mt-1">Select an active facility deployment to monitor telemetry or run threat-zone calculations</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {facilities && facilities.length > 0 ? (
          facilities.map((fac) => {
            const assetCount = fac.assets?.[0]?.count || 0;
            return (
              <div key={fac.id} className="bg-surface border border-border rounded-md p-6 flex flex-col justify-between hover:border-accent transition-colors group">
                <div>
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-10 h-10 bg-accent/15 border border-accent/20 flex items-center justify-center rounded">
                      <Factory className="text-accent w-5 h-5" />
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase ${
                      fac.status === "operational" ? "bg-operational/15 text-operational border border-operational/20" :
                      "bg-border text-text-secondary border border-border"
                    }`}>
                      {fac.status}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-text-primary group-hover:text-accent transition-colors uppercase tracking-wider">{fac.name}</h3>
                  <p className="text-text-secondary text-xs line-clamp-2 mt-1.5 leading-relaxed">{fac.description}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-border/50 flex justify-between items-center text-xs">
                  <div className="flex items-center gap-1 text-text-secondary">
                    <Activity className="w-3.5 h-3.5 text-accent" />
                    <span>{assetCount} Hazardous Assets</span>
                  </div>
                  <Link
                    to={`/facilities/${fac.id}`}
                    className="text-accent font-semibold uppercase tracking-wider hover:underline"
                  >
                    ENTER GIS →
                  </Link>
                </div>
              </div>
            );
          })
        ) : (
          <div className="col-span-full bg-surface border border-border rounded-md p-12 text-center text-text-secondary">
            No facilities currently defined in the database.
          </div>
        )}
      </div>
    </div>
  );
}
