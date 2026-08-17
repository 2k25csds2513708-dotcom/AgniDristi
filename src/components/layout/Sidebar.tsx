import { NavLink, useLocation } from "react-router-dom";
import { LayoutDashboard, Factory, Flame, History, FileText, Settings, Activity, Sliders } from "lucide-react";
import { useAuth } from "../../lib/auth";

export function Sidebar() {
  const { logout, profile } = useAuth();
  const location = useLocation();

  const navItems = [
    { name: "Overview", path: "/", icon: LayoutDashboard, exact: true },
    { name: "Facilities", path: "/facilities", icon: Factory, exact: false },
    { name: "Scenario Lab", path: "/scenarios/new", icon: Flame, exact: true },
    { name: "What-If Simulator", path: "/what-if", icon: Sliders, exact: true },
    { name: "Scenario History", path: "/scenarios", icon: History, exact: true },
    { name: "Reports", path: "/reports", icon: FileText, exact: false },
    { name: "Settings", path: "/settings", icon: Settings, exact: true },
  ];

  return (
    <aside className="fixed left-0 top-0 h-full w-72 bg-[#0c141d] z-50 flex flex-col border-r border-border">
      {/* Brand logo header */}
      <div className="p-6 flex items-center gap-3 border-b border-border">
        <div className="w-8 h-8 bg-accent flex items-center justify-center rounded">
          <Activity className="text-base text-accent-bg w-5 h-5 animate-pulse" />
        </div>
        <span className="font-display text-md font-bold text-text-primary tracking-wider uppercase">AGNI DRISHTI</span>
      </div>

      {/* Nav items */}
      <nav className="flex-1 py-6 px-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.exact
            ? location.pathname === item.path
            : location.pathname === item.path || location.pathname.startsWith(item.path + "/");
          return (
            <NavLink
              key={item.name}
              to={item.path}
              className={`flex items-center px-4 py-3 rounded-md transition-all text-xs font-semibold uppercase tracking-wider ${
                isActive
                  ? "bg-accent/15 text-accent border-r-2 border-accent"
                  : "text-text-secondary hover:bg-surface hover:text-text-primary"
              }`}
            >
              <Icon className="mr-3 w-4 h-4" />
              <span>{item.name}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* User profile footer info */}
      <div className="p-6 border-t border-border flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-surface border border-border flex items-center justify-center text-text-primary">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
            ) : (
              <span className="material-symbols-outlined text-[20px]">person</span>
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-text-primary truncate">{profile?.full_name || "User"}</span>
            <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">{profile?.role || "viewer"}</span>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full bg-surface hover:bg-base border border-border text-text-secondary hover:text-text-primary py-2 rounded text-center text-xs font-semibold uppercase tracking-wider transition-colors mt-2"
        >
          Sign Out
        </button>
      </div>
    </aside>
  );
}
