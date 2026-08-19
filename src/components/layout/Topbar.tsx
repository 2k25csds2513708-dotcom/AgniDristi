import { Bell, ChevronDown, MapPin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { useFacilityStore } from "../../store/facilityStore";

export function Topbar() {
  const { activeFacilityId, setActiveFacilityId } = useFacilityStore();

  // Queries facilities to list them
  const { data: facilities } = useQuery({
    queryKey: ["facilities", "list"],
    queryFn: async () => {
      const { data } = await supabase.from("facilities").select("*");
      return data || [];
    },
  });

  const activeFacility = facilities?.find((f) => f.id === activeFacilityId) || facilities?.[0];

  return (
    <header className="fixed top-0 left-72 right-0 h-16 bg-[#08111a]/80 backdrop-blur-md border-b border-border z-40 flex items-center justify-between px-8 shadow-sm">
      <div className="flex items-center gap-6">
        <div className="flex flex-col">
          <span className="text-[9px] uppercase font-semibold text-text-secondary tracking-wider font-mono">Active Command Center</span>
          <div className="relative group flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-accent flex-shrink-0" />
            <select
              value={activeFacility?.id || ""}
              onChange={(e) => setActiveFacilityId(e.target.value)}
              className="bg-transparent text-text-primary hover:text-accent font-display text-sm font-bold uppercase tracking-wider cursor-pointer border-none outline-none appearance-none pr-5 py-0.5"
            >
              {facilities?.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#0c1522] text-text-primary text-xs font-mono font-normal">
                  {f.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-accent pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" />
          </div>
        </div>
        <div className="h-8 w-[1px] bg-border" />
        <div className="flex items-center gap-1.5 bg-accent/5 border border-accent/15 px-3 py-1 rounded-full">
          <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
          <span className="font-mono text-[10px] text-accent font-semibold tracking-wider">COMMAND NODE ACTIVE</span>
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
