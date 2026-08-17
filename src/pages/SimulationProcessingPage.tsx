import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { runSimulationClientSide } from "../lib/simulationRunner";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function SimulationProcessingPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("Initializing modeling framework...");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;

    async function triggerRun() {
      if (!id) return;
      try {
        setStage("Resolving meteorological parameters & weather arrays...");
        setProgress(15);
        await new Promise((resolve) => setTimeout(resolve, 600));

        setStage("Initializing spatial mesh coordinates...");
        setProgress(35);
        await new Promise((resolve) => setTimeout(resolve, 600));

        setStage("Executing consequence calculation engines...");
        setProgress(60);

        try {
          const { data, error } = await supabase.functions.invoke("run-simulation", {
            body: { scenarioId: id },
          });
          if (error || !data) throw error || new Error("Calculation fallback needed");
        } catch {
          // Seamless client-side execution if Edge Function is not deployed
          await runSimulationClientSide(id);
        }

        setProgress(90);
        setStage("Plotting danger contours & hazard polygons...");
        await new Promise((resolve) => setTimeout(resolve, 500));

        setProgress(100);
        setStage("Modeling run finalized.");
        await new Promise((resolve) => setTimeout(resolve, 300));

        if (active) {
          navigate(`/scenarios/${id}/results`);
        }
      } catch (err: any) {
        console.error(err);
        if (active) {
          setErrorMsg(err.message || "An unexpected error occurred during execution.");
        }
      }
    }

    triggerRun();

    return () => {
      active = false;
    };
  }, [id, navigate]);

  return (
    <div className="min-h-[50vh] w-full flex flex-col justify-center items-center p-8 max-w-lg mx-auto">
      <div className="bg-surface border border-border rounded-lg p-8 w-full text-center relative overflow-hidden flex flex-col items-center">
        <div className="w-16 h-16 bg-accent/20 border border-accent rounded-full flex items-center justify-center mb-6">
          <RefreshCw className="text-accent w-8 h-8 animate-spin" />
        </div>

        <h3 className="font-display text-base font-bold text-text-primary uppercase tracking-wider mb-2">Simulating Threat Zones</h3>
        <p className="text-text-secondary text-xs font-mono h-8">{stage}</p>

        {/* Progress Bar */}
        <div className="w-full bg-base h-2 rounded overflow-hidden mt-6 border border-border">
          <div
            className="bg-accent h-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="font-mono text-xs text-accent mt-2 font-bold">{progress}%</span>

        {errorMsg && (
          <div className="bg-severity-extreme/10 border border-severity-extreme text-severity-extreme text-xs px-4 py-3 rounded mt-6 flex items-center gap-2 text-left">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
}
