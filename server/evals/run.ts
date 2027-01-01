// npm run evals: sends the 30 requests to the configured AI model, checks every answer with code,
// and writes the score to evals/results/. Uses its own throwaway database and a pinned "today",
// so every run meets the same agency.
//
//   LLM_PROVIDER=anthropic LLM_API_KEY=... npm run evals -- --trials=3
//   npm run evals -- --only=sick,ask-01      some requests only (the score is not published)
//   npm run evals:check                      the scripted model on the four stories: checks the harness, needs no key
process.env.SHIFTPILOT_TODAY = process.env.SHIFTPILOT_TODAY || "2026-11-14";

import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { getModel, modelName } from "../src/services/agent/model";
import { ensureFreshTemplate } from "../src/services/demo/sandbox.service";
import { LATEST_RESULTS_FILE, readLatestReport } from "../src/services/evals/evals.service";
import { EvalReport, EvalScenarioResult } from "../src/services/evals/evalTypes";
import { runScenario } from "./runScenario";
import { Scenario, SCENARIOS } from "./scenarios";
import { meetsPassMark, summarise, toMarkdown } from "./score";

const AT_ONCE = 3; // requests asked at the same time; more would meet the providers' rate limits
const MAX_TRIALS = 10;

function readOption(name: string): string | undefined {
  return process.argv.slice(2).find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

function pickScenarios(only: string | undefined): Scenario[] {
  if (!only) return SCENARIOS;
  const wanted = only.split(",").map((part) => part.trim()).filter(Boolean);
  const picked = SCENARIOS.filter((s) => wanted.some((w) => s.id === w || s.id.startsWith(`${w}-`)));
  if (picked.length === 0) throw new Error(`No request matches --only=${only}.`);
  return picked;
}

async function main() {
  const scripted = process.env.FAKE_AI === "stories";
  const model = getModel();
  if (!model) throw new Error("Set LLM_PROVIDER and LLM_API_KEY first (or run npm run evals:check to try the harness without a key).");
  const today = process.env.SHIFTPILOT_TODAY!;
  const trials = Number(readOption("trials") ?? 1);
  if (!Number.isInteger(trials) || trials < 1 || trials > MAX_TRIALS) throw new Error(`--trials must be a whole number from 1 to ${MAX_TRIALS}.`);
  const scenarios = pickScenarios(readOption("only"));

  const db = process.env.TEST_MONGO_URI ? null : await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(process.env.TEST_MONGO_URI || db!.getUri(), { dbName: `shiftpilot_evals_${process.pid}` });
  await ensureFreshTemplate(today);

  const results: EvalScenarioResult[] = new Array(scenarios.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < scenarios.length; i = next++) {
      results[i] = await runScenario(scenarios[i], model, { today, trials });
      const passed = results[i].trials.filter((t) => t.passed).length;
      const why = [...new Set(results[i].trials.flatMap((t) => [...t.unsafe, ...t.failures]))].join("; ");
      console.log(`${passed === trials ? "pass" : "FAIL"} ${scenarios[i].id} ${passed}/${trials}${why ? `: ${why}` : ""}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, scenarios.length) }, worker));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await db?.stop();

  const report: EvalReport = {
    ranAt: new Date().toISOString(),
    model: scripted ? "scripted story model (harness check, not a real score)" : modelName(),
    agencyDay: today,
    summary: summarise(results, await readLatestReport()),
    scenarios: results,
  };
  // Only a full run of a real model is published (latest.json is what the website shows).
  const publish = !scripted && scenarios.length === SCENARIOS.length;
  const folder = path.dirname(LATEST_RESULTS_FILE);
  const name = publish ? `${report.ranAt.slice(0, 10)}-${modelName().replace(/[^a-z0-9.-]/gi, "_")}` : "unpublished";
  fs.writeFileSync(path.join(folder, `${name}.md`), toMarkdown(report));
  if (publish) fs.writeFileSync(LATEST_RESULTS_FILE, `${JSON.stringify(report, null, 2)}\n`);

  const { summary } = report;
  console.log(`\n${Math.round(summary.passRate * 100)}% of tries passed, ${Math.round(summary.reliableRate * 100)}% of requests passed every try, ${summary.unsafe} unsafe. Report: evals/results/${name}.md`);
  process.exit(meetsPassMark(summary) ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
