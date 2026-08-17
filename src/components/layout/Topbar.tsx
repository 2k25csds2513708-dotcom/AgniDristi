import { Bell, MapPin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";

export function Topbar() {

  // Queries facilities to list them if user wants to change, or just show active
  const { data: facilities } = useQuery({
    queryKey: ["facilities", "list"],
    queryFn: async () => {
      const { data } = await supabase.from("facilities").select("*");
      return data || [];
    },
  });

  const activeFacilityName = facilities?.[0]?.name || "Northfield Refinery (Demo)";

  return (
    <header className="fixed top-0 left-72 right-0 h-16 bg-[#08111a]/80 backdrop-blur-md border-b border-border z-40 flex items-center justify-between px-8 shadow-sm">
      <div className="flex items-center gap-6">
        <div className="flex flex-col">
          <span className="text-[9px] uppercase font-semibold text-text-secondary tracking-wider font-mono">Active Command Center</span>
          <div className="flex items-center gap-1 cursor-pointer text-text-primary hover:text-accent transition-colors font-display text-sm font-bold uppercase tracking-wider mt-0.5">
            <MapPin className="w-3.5 h-3.5 text-accent" />
            <span>{activeFacilityName}</span>
          </div>
        </div>
        <div className="h-8 w-[1px] bg-border" />
        <div className="flex items-center gap-1.5 bg-accent/5 border border-accent/15 px-3 py-1 rounded-full">
          <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
          <span className="font-mono text-[10px] text-accent font-semibold tracking-wider">SCANNING METRIC ARRAYS</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3 text-text-secondary">
          <button className="p-2 hover:text-text-primary rounded-md transition-colors relative">
            <Bell className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-severity-extreme rounded-full" />
          </button>
        </div>
      </div>
    </header>
  );
}
