import { Outlet } from "react-router-dom";
import { Sidebar } from "../components/layout/Sidebar";
import { Topbar } from "../components/layout/Topbar";
import { Cpu, Radio } from "lucide-react";

export function DashboardLayout() {
  return (
    <div className="min-h-screen bg-base text-text-primary flex">
      {/* Sidebar Navigation */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 pl-72 flex flex-col min-h-screen relative pb-10">
        {/* Topbar Header */}
        <Topbar />

        {/* Dynamic Route Pages */}
        <main className="flex-grow pt-16 w-full">
          <Outlet />
        </main>

        {/* Status Indicator Footer */}
        <footer className="absolute bottom-0 left-0 right-0 h-10 bg-[#060c12] border-t border-border px-8 flex items-center justify-between z-40">
          <div className="flex items-center gap-6 font-mono text-[10px] text-text-secondary">
            <div className="flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-accent" />
              <span>SYSTEM NODE: AD-01-IND</span>
            </div>
            <div className="flex items-center gap-1">
              <Radio className="w-3.5 h-3.5 text-accent" />
              <span>TELEMETRY SYNC: 98.4%</span>
            </div>
          </div>
          <div className="flex items-center gap-6 font-mono text-[10px] text-text-secondary">
            <span>LAT: 26.8467 N</span>
            <span>LON: 80.9462 E</span>
            <div className="flex items-center gap-1.5 text-accent">
              <div className="w-1.5 h-1.5 rounded-full bg-accent animate-ping" />
              <span>SYNC OK</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
