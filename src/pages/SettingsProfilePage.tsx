import { useState } from "react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { RefreshCw } from "lucide-react";

export default function SettingsProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [role, setRole] = useState<"viewer" | "operator" | "admin">(profile?.role || "viewer");
  const [updating, setUpdating] = useState(false);
  const [success, setSuccess] = useState(false);

  const avatars = [
    { name: "Cyan Radar", url: "https://api.dicebear.com/7.x/bottts-neutral/svg?seed=cyan-radar&backgroundColor=06b6d4" },
    { name: "Crisis Core", url: "https://api.dicebear.com/7.x/bottts-neutral/svg?seed=crisis-core&backgroundColor=ef4444" },
    { name: "Amber Shield", url: "https://api.dicebear.com/7.x/bottts-neutral/svg?seed=amber-shield&backgroundColor=f97316" },
  ];

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setUpdating(true);
    setSuccess(false);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No active user session.");

      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          avatar_url: avatarUrl,
          role: role,
        })
        .eq("id", user.id);
      if (error) throw error;

      await refreshProfile();
      setSuccess(true);
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Failed to update profile settings.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="px-8 py-6 w-full max-w-2xl mx-auto flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">Operator Settings</h1>
        <p className="text-text-secondary text-xs mt-1">Configure profile details and dashboard options</p>
      </div>

      <div className="bg-surface border border-border p-8 rounded-lg shadow-lg">
        {success && (
          <div className="bg-operational/15 border border-operational text-operational text-xs px-4 py-3 rounded mb-6">
            Settings updated successfully!
          </div>
        )}

        <form onSubmit={handleUpdate} className="space-y-6">
          {/* Avatar selector */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-3">Operator Avatar</label>
            <div className="flex gap-4">
              {avatars.map((av) => (
                <button
                  key={av.name}
                  type="button"
                  onClick={() => setAvatarUrl(av.url)}
                  className={`w-14 h-14 rounded-full border-2 overflow-hidden transition-all ${
                    avatarUrl === av.url ? "border-accent scale-105" : "border-border hover:border-text-secondary"
                  }`}
                >
                  <img src={av.url} alt={av.name} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Details */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">Full Operator Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">Assigned Command Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent font-mono uppercase"
            >
              <option value="viewer">Viewer (Read-Only)</option>
              <option value="operator">Operator (Standard Read/Write)</option>
              <option value="admin">Admin (Full System Control)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={updating}
            className="flex items-center gap-2 bg-accent hover:bg-accent/80 text-base-bg font-semibold uppercase tracking-wider px-5 py-2.5 rounded transition-all text-xs"
          >
            {updating && <RefreshCw className="w-4 h-4 animate-spin text-base-bg" />}
            <span>Save Settings</span>
          </button>
        </form>
      </div>
    </div>
  );
}
