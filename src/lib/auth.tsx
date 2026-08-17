import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "./supabase";

export interface Profile {
  id: string;
  full_name: string;
  role: "viewer" | "operator" | "admin";
  organization: string | null;
  phone: string | null;
  avatar_url: string | null;
}

interface AuthState {
  user: any | null;
  profile: Profile | null;
  loading: boolean;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  profile: null,
  loading: true,
  logout: async () => {},
  refreshProfile: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: any | null; profile: Profile | null; loading: boolean }>({
    user: null,
    profile: null,
    loading: true,
  });

  useEffect(() => {
    // Initial session load
    supabase.auth.getSession().then(({ data: { session } }) => {
      loadProfile(session?.user ?? null);
    });

    // Auth change listener
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session?.user ?? null);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function loadProfile(user: any | null) {
    if (!user) {
      setState({ user: null, profile: null, loading: false });
      return;
    }

    try {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      if (error) {
        console.error("Error loading user profile:", error);
        setState({ user, profile: null, loading: false });
      } else {
        setState({ user, profile: data as Profile, loading: false });
      }
    } catch (e) {
      console.error(e);
      setState({ user, profile: null, loading: false });
    }
  }

  const logout = async () => {
    setState((s) => ({ ...s, loading: true }));
    await supabase.auth.signOut();
  };

  const refreshProfile = async () => {
    await loadProfile(state.user);
  };

  return (
    <AuthContext.Provider value={{ ...state, logout, refreshProfile }}>
      {state.loading ? (
        <div className="flex h-screen w-screen items-center justify-center bg-base text-text-primary">
          <div className="flex flex-col items-center gap-4">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
            <div className="font-display text-lg tracking-wider">AGNIDRISHTI COMMAND SYSTEMS</div>
          </div>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
