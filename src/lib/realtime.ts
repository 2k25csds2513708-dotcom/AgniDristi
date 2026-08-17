import { useEffect } from "react";
import { supabase } from "./supabase";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

export function useRealtimeChannel(
  channelName: string,
  table: "scenarios" | "simulation_results" | "hazard_zones" | "assets" | "activity_events",
  filter: string,
  onChange: (payload: RealtimePostgresChangesPayload<any>) => void
) {
  useEffect(() => {
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table, filter }, onChange)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelName, table, filter, onChange]);
}
