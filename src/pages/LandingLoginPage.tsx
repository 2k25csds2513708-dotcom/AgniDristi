import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";

export default function LandingLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (error) throw error;
        alert("Registration successful! Check your email or sign in directly if auto-confirmed.");
        setIsSignUp(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        navigate("/");
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "An authentication error occurred.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-screen bg-base text-text-primary flex items-center justify-center relative overflow-hidden font-body px-4">
      {/* Concentric rings watermark */}
      <div className="absolute inset-0 pointer-events-none opacity-5 flex items-center justify-center">
        <div className="w-[800px] h-[800px] rounded-full border border-accent animate-[pulse_10s_infinite]" />
        <div className="absolute w-[600px] h-[600px] rounded-full border border-accent" />
        <div className="absolute w-[400px] h-[400px] rounded-full border border-accent" />
      </div>

      <div className="w-full max-w-md bg-surface border border-border p-8 rounded-lg relative z-10">
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 bg-accent/20 border border-accent flex items-center justify-center rounded-lg mb-4">
            <span className="material-symbols-outlined text-accent text-[28px] animate-pulse">radar</span>
          </div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">AGNIDRISHTI</h1>
          <p className="font-body text-xs text-text-secondary mt-1">Explosion Threat-Zone Intelligence & Support</p>
        </div>

        {errorMsg && (
          <div className="bg-severity-extreme/10 border border-severity-extreme text-severity-extreme text-xs px-4 py-3 rounded mb-4">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-base border border-border rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-accent hover:bg-accent/80 text-base font-semibold uppercase tracking-wider py-2.5 rounded transition-all text-[13px] disabled:opacity-50 mt-2"
          >
            {loading ? "Authenticating..." : isSignUp ? "Create Account" : "Sign In"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-border flex flex-col items-center gap-2">
          <button
            onClick={() => setIsSignUp(!isSignUp)}
            className="text-accent hover:underline text-xs"
          >
            {isSignUp ? "Already have an account? Sign In" : "Need an account? Register"}
          </button>

          <div className="bg-[#122131]/50 border border-border/50 rounded-md p-3 text-[11px] text-text-secondary text-center mt-2 max-w-xs">
            <span className="font-semibold block text-text-primary mb-1">Demo Credentials:</span>
            Email: <span className="font-mono text-accent">operator@agnidrishti.com</span> / PW: <span className="font-mono text-accent">password123</span>
          </div>
        </div>
      </div>
    </div>
  );
}
