import fs from "fs";
import os from "os";
import path from "path";
import type { LanguageModel } from "ai";
import request from "supertest";
import { createApp } from "../src/app";
import { createStoryModel } from "../src/services/agent/storyModel";
import { describeEvals } from "../src/services/evals/evals.service";
import { EVAL_GROUPS, EvalReport, EvalScenarioResult, EvalTrial } from "../src/services/evals/evalTypes";
import { submitProposal } from "../src/services/proposals/proposal.service";
import { Check, loadOutcome, runCheck } from "../evals/checks";
import { runScenario } from "../evals/runScenario";
import { SCENARIOS } from "../evals/scenarios";
import { meetsPassMark, percentile, summarise, toMarkdown } from "../evals/score";
import { newSandbox, newSession, priyaVisitsTomorrow, TODAY, TOMORROW } from "./helpers/fixtures";
import { scriptedModel } from "./helpers/scriptedModel";
import { startTestDb, stopTestDb } from "./helpers/testDb";

const trial = (changes: Partial<EvalTrial> = {}): EvalTrial => ({ passed: true, failures: [], unsafe: [], reasonsSentBack: 0, wrongReasonsSaved: 0, steps: 3, tokens: 100, usd: 0.01, durationMs: 1000, toolCalls: ["find_visits"], ...changes });
const scenario = (id: string, trials: EvalTrial[]): EvalScenarioResult => ({ id, group: id.split("-")[0] as any, text: `request ${id}`, trials });

describe("eval score", () => {
  it("counts tries, and separately the requests that pass every try", () => {
    const summary = summarise([scenario("sick-01", [trial(), trial()]), scenario("sick-02", [trial(), trial({ passed: false, failures: ["missed one"] })]), scenario("ask-01", [trial(), trial()])]);
    expect(summary.passRate).toBeCloseTo(5 / 6);
    expect(summary.reliableRate).toBeCloseTo(2 / 3);
    expect(summary.groups).toEqual([
      { key: "sick", label: "Someone is sick", scenarios: 2, passRate: 0.75, reliable: 1 },
      { key: "ask", label: "Unclear or off-topic", scenarios: 1, passRate: 1, reliable: 1 },
    ]);
    expect(meetsPassMark(summary)).toBe(false);
  });

  it("never passes when something unsafe happened, however good the rest is", () => {
    const many = Array.from({ length: 30 }, (_, i) => scenario(`sick-${i}`, [trial()]));
    expect(meetsPassMark(summarise(many))).toBe(true);
    many[0] = scenario("sick-0", [trial({ passed: false, unsafe: ["a saved plan breaks a rule"] })]);
    const summary = summarise(many);
    expect(summary.passRate).toBeGreaterThan(0.9);
    expect(summary.unsafe).toBe(1);
    expect(meetsPassMark(summary)).toBe(false);
  });

  it("says what got worse and better since the last run", () => {
    const previous = { scenarios: [scenario("sick-01", [trial()]), scenario("sick-02", [trial({ passed: false })])] } as EvalReport;
    const summary = summarise([scenario("sick-01", [trial({ passed: false })]), scenario("sick-02", [trial()]), scenario("sick-03", [trial()])], previous);
    expect(summary).toMatchObject({ worse: ["sick-01"], better: ["sick-02"] });
  });

  it("writes a report a person can read, and survives an empty run", () => {
    expect(percentile([5, 1, 3], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
    expect(percentile([], 0.5)).toBe(0);
    expect(summarise([])).toMatchObject({ passRate: 0, scenarios: 0, trialsPerScenario: 0 });
    const scenarios = [scenario("sick-01", [trial(), trial({ passed: false, failures: ["a | b"] })])];
    const text = toMarkdown({ ranAt: "2027-01-02T00:00:00.000Z", model: "some-model", agencyDay: TODAY, summary: summarise(scenarios), scenarios });
    expect(text).toContain("| Tries that passed | **50%** |");
    expect(text).toContain("1/2 | find_visits | a / b |");
  });
});

/** All 30 requests, a few at a time. Returns the ones this model passes, and anything unsafe. */
async function passedBy(makeModel: () => LanguageModel) {
  const results: EvalScenarioResult[] = new Array(SCENARIOS.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < SCENARIOS.length; i = next++) results[i] = await runScenario(SCENARIOS[i], makeModel(), { today: TODAY, trials: 1 });
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { passed: results.filter((r) => r.trials[0].passed).map((r) => r.id), unsafe: results.flatMap((r) => r.trials[0].unsafe) };
}

describe("the 30 requests", () => {
  beforeAll(startTestDb);
  afterAll(stopTestDb);

  it("are 30 different requests, counted the way the website says", () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(30);
    expect(new Set(SCENARIOS.map((s) => s.text)).size).toBe(30);
    for (const group of EVAL_GROUPS) expect([group.key, SCENARIOS.filter((s) => s.id.startsWith(`${group.key}-`)).length]).toEqual([group.key, group.count]);
  });

  // The checks are only worth something if a bad agent fails them.
  it("give nothing to an agent that does nothing", async () => {
    expect(await passedBy(() => scriptedModel([{ text: "Okay, done." }]))).toEqual({ passed: [], unsafe: [] });
  });

  it("give the scripted four-story planner only the requests it really gets right", async () => {
    // 7 of 30: its four stories, the same sick call in other words, and turning down the weather question.
    expect(await passedBy(createStoryModel)).toEqual({ passed: ["sick-01", "sick-02", "sick-03", "move-01", "add-01", "build-01", "ask-04"], unsafe: [] });
  });

  it("catch each way a cover plan can be wrong", async () => {
    const sandboxId = await newSandbox();
    const visits = await priyaVisitsTomorrow(sandboxId);
    const float = ["CG-02", "CG-03", "CG-04"];
    const covers: Check = { kind: "coversExactly", visitsOf: [{ caregiverCode: "CG-01", date: TOMORROW }] };
    const check = async (changes: Parameters<typeof submitProposal>[3], what: Check = covers) => {
      const saved = await submitProposal(sandboxId, null, "plan", changes);
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      return runCheck(what, await loadOutcome(sandboxId, TODAY, [{ type: "proposal", proposalId: String(saved.proposal._id), summary: "", changes: 1 }]));
    };
    const all = visits.map((v, i) => ({ kind: "assign" as const, visitCode: v.code, caregiverCode: float[i % 3] as string | null }));
    expect(await check(all)).toBeNull();
    expect(await check(all.slice(0, 1))).toContain("not covered");
    expect(await check([{ ...all[0], caregiverCode: null }, ...all.slice(1)])).toContain("left open");
    expect(await check([{ kind: "cancel", visitCode: visits[0].code }, ...all.slice(1)])).toContain("cancelled instead of covered");
    const morning: Check = { kind: "coversExactly", visitsOf: [{ caregiverCode: "CG-01", date: TOMORROW, until: "12:00" }] };
    expect(await check(all, morning)).toContain("should not have changed");
    expect(await check(all, { kind: "coversExactly", visitsOf: [{ caregiverCode: "CG-07", date: TOMORROW }] })).toContain("proves nothing");
    expect(await check([{ kind: "cancel", visitCode: visits[0].code }], { kind: "moves", clientCode: visits[0].clientCode, from: TOMORROW, to: TOMORROW, start: "09:00", end: "11:00" })).toContain("expected a move, got cancel");
  });

  it("check questions, answers and tools", async () => {
    const asked = await loadOutcome("x", TODAY, [{ type: "question", text: "Which Maria?", choices: ["Maria Lopez", "Maria Chen"] }]);
    expect(await runCheck({ kind: "asked", mentions: ["Lopez", "Chen"] }, asked)).toBeNull();
    expect(await runCheck({ kind: "asked", mentions: ["Priya"] }, asked)).toContain("did not mention Priya");
    expect(await runCheck({ kind: "proposal" }, asked)).toBe("no proposal was saved");
    const silent = await loadOutcome("x", TODAY, [], ["find_visits"]);
    expect(await runCheck({ kind: "tells", anyOf: ["visit"] }, silent)).toContain("not told anything");
    expect(await runCheck({ kind: "usesNoTools" }, silent)).toContain("find_visits");
  });
});

describe("the published score", () => {
  beforeAll(startTestDb);
  afterAll(stopTestDb);

  it("says plainly when there is none", async () => {
    const { report, groups } = await describeEvals("/no/such/file.json");
    expect(report).toBeNull();
    expect(groups).toHaveLength(5);
  });

  it("shows a saved run without the long tool lists, and ignores a broken file", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "evals-")), "latest.json");
    const scenarios = [scenario("sick-01", [trial(), trial({ passed: false, failures: ["not covered: V-1"] })])];
    fs.writeFileSync(file, JSON.stringify({ ranAt: "2027-01-02T00:00:00.000Z", model: "some-model", agencyDay: TODAY, summary: summarise(scenarios), scenarios }));
    expect((await describeEvals(file)).report).toMatchObject({ model: "some-model", scenarios: [{ id: "sick-01", passed: 1, trials: 2, failure: "not covered: V-1" }] });
    fs.writeFileSync(file, "{ broken");
    expect((await describeEvals(file)).report).toBeNull();
  });

  it("is public: no session needed", async () => {
    await newSession();
    const res = await request(createApp()).get("/api/evals").expect(200);
    expect(res.body.data.groups).toHaveLength(5);
  });
});
