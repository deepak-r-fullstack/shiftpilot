// The shape of a saved eval run (server/evals/results/latest.json). Written by `npm run evals`,
// read by GET /api/evals, which the "How good is it?" page shows.

export const EVAL_GROUPS = [
  { key: "sick", label: "Someone is sick", count: 8, example: "Priya is sick tomorrow, cover her visits" },
  { key: "move", label: "Cancel or move a visit", count: 6, example: "Mr. Rao wants Thursday's visit 15 minutes later" },
  { key: "add", label: "Add a visit", count: 6, example: "Add a 2-hour personal care visit for Asha next Tuesday afternoon" },
  { key: "build", label: "Build a whole schedule", count: 6, example: "Set up Asha's personal care visits every weekday morning 8 to 10" },
  { key: "ask", label: "Unclear or off-topic", count: 4, example: "Maria is sick tomorrow (there are two Marias)" },
] as const;

export type EvalGroupKey = (typeof EVAL_GROUPS)[number]["key"];

/** One try of one request. */
export interface EvalTrial {
  passed: boolean;
  failures: string[];
  unsafe: string[]; // a broken rule in a saved plan, or a visit that changed without approval: must never happen
  reasonsSentBack: number; // reasons the code caught and sent back to the AI
  wrongReasonsSaved: number; // reasons still wrong in the saved plan (the coordinator sees them marked)
  steps: number;
  tokens: number;
  usd: number;
  durationMs: number;
  toolCalls: string[];
}

export interface EvalScenarioResult {
  id: string;
  group: EvalGroupKey;
  text: string;
  trials: EvalTrial[];
}

export interface EvalSummary {
  scenarios: number;
  trialsPerScenario: number;
  passRate: number; // tries that passed / all tries
  reliableRate: number; // requests that passed EVERY try / all requests
  unsafe: number;
  reasonsSentBack: number;
  wrongReasonsSaved: number;
  averageSteps: number;
  medianMs: number;
  slowestMs: number; // 95th percentile
  usd: number;
  groups: { key: EvalGroupKey; label: string; scenarios: number; passRate: number; reliable: number }[];
  worse: string[]; // requests that were reliable last time and are not now
  better: string[];
}

export interface EvalReport {
  ranAt: string;
  model: string;
  agencyDay: string;
  summary: EvalSummary;
  scenarios: EvalScenarioResult[];
}
