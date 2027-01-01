import fs from "fs/promises";
import path from "path";
import { logger, serializeError } from "../../utils/logger";
import { EVAL_GROUPS, EvalReport } from "./evalTypes";

// The last published eval run of the real model. The file is committed by a person (or by the
// "Run evals" workflow), so the page can only ever show a run that really happened.
export const LATEST_RESULTS_FILE = path.resolve(__dirname, "../../../evals/results/latest.json");

/** Reads the published run. Returns null when none has been published, or the file cannot be read. */
export async function readLatestReport(file = LATEST_RESULTS_FILE): Promise<EvalReport | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as EvalReport;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") logger.warn("eval results could not be read", serializeError(err));
    return null;
  }
}

/** What the "How good is it?" page shows: the score without the long list of tool calls. */
export async function describeEvals(file?: string) {
  const report = await readLatestReport(file);
  return {
    groups: EVAL_GROUPS,
    report: report && {
      ranAt: report.ranAt,
      model: report.model,
      summary: report.summary,
      scenarios: report.scenarios.map((s) => ({
        id: s.id,
        group: s.group,
        text: s.text,
        passed: s.trials.filter((t) => t.passed).length,
        trials: s.trials.length,
        failure: s.trials.find((t) => !t.passed)?.failures[0] ?? null,
      })),
    },
  };
}
