import { supabase } from "./supabase";
import {
  runSimulationClientSide,
  explainSimulationClientSide,
  generateReportClientSide,
  compareScenariosClientSide,
} from "./simulationRunner";

export interface AffectedAsset {
  assetId: string;
  assetName: string;
  exposureCategory: string;
  isDominoCandidate: boolean;
}

export async function runSimulationForScenario(scenarioId: string) {
  try {
    const { data, error } = await supabase.functions.invoke("run-simulation", {
      body: { scenarioId },
    });
    if (error || !data) throw error || new Error("Edge function unavailable");
    return data;
  } catch {
    return await runSimulationClientSide(scenarioId);
  }
}

export async function askCopilot(simulationResultId: string, question?: string) {
  try {
    const { data, error } = await supabase.functions.invoke("ai-copilot-explain", {
      body: { simulationResultId, question },
    });
    if (error || !data) throw error || new Error("Edge function unavailable");
    return data as { answer: string; groundedIn: string[] };
  } catch {
    return await explainSimulationClientSide(simulationResultId, question);
  }
}

export async function generateReport(simulationResultId: string, title?: string) {
  try {
    const { data, error } = await supabase.functions.invoke("generate-report", {
      body: { simulationResultId, title },
    });
    if (error || !data) throw error || new Error("Edge function unavailable");
    return data as {
      reportId: string;
      content: any;
    };
  } catch {
    return await generateReportClientSide(simulationResultId, title);
  }
}

export async function compareScenarios(scenarioAId: string, scenarioBId: string) {
  try {
    const { data, error } = await supabase.functions.invoke("compare-scenarios", {
      body: { scenarioAId, scenarioBId },
    });
    if (error || !data) throw error || new Error("Edge function unavailable");
    return data as {
      comparisonId: string;
      deltas: {
        exposedAssetsCount: number | null;
        exposedPopulation: number;
        riskChange: string;
      };
    };
  } catch {
    return await compareScenariosClientSide(scenarioAId, scenarioBId);
  }
}
