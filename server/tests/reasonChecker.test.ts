import request from "supertest";
import { createApp } from "../src/app";
import { Proposal } from "../src/models/proposal.model";
import { Visit } from "../src/models/visit.model";
import { setModelOverride } from "../src/services/agent/model";
import { submitProposal } from "../src/services/proposals/proposal.service";
import { findCandidatesForVisit } from "../src/services/scheduling/candidates.service";
import { toVisitFacts } from "../src/services/scheduling/mappers";
import { checkReason, ReasonTruth } from "../src/services/scheduling/reasonChecker";
import { atDenver } from "../src/utils/time";
import { newSession, priyaVisitsTomorrow } from "./helpers/fixtures";
import { parseEvents, scriptedModel } from "./helpers/scriptedModel";
import { startTestDb, stopTestDb } from "./helpers/testDb";

const truth: ReasonTruth = {
  caregiverName: "Daniel Brooks",
  distanceKm: 3.2,
  pastVisits: 4,
  hoursLeftThisWeek: 12.5,
  visitStart: "09:00",
  visitEnd: "11:00",
  oldStart: "14:00",
  oldEnd: "16:00",
  otherCaregiverNames: ["Grace Okafor", "Ben Carter"],
};
const check = (text: string, changes: Partial<ReasonTruth> = {}) => checkReason(text, { ...truth, ...changes });

describe("reason checker", () => {
  it.each([
    "Daniel Brooks: free 9:00–11:00, has the skill, 3.2 km away, 4 past visits with this client",
    "Lives about 3 km away",
    "Only 2 miles away",
    "Lives within 5 km of the client",
    "Free 8:00 to 12:00 that day",
    "Free 9–11 am",
    "Moved from 2:00 pm - 4:00 pm because the client asked",
    "Has visited this client before",
    "Has 12.5 hours left this week",
  ])("accepts: %s", (text) => expect(check(text)).toEqual({ status: "checked", problems: [] }));

  it.each([
    ["Daniel Brooks: 1.1 km away", "3.2 km"],
    ["Within 2 km of the client", "3.2 km"],
    ["12 past visits with this client", "4 past visits"],
    ["New to this client but close", "4 past visits"],
    ["Free 13:00–15:00", "09:00–11:00"],
    ["Free 9:00 pm - 11:00 pm", "09:00–11:00"],
    ["Has 30 hours left this week", "12.5 hours"],
    ["Grace Okafor is close and free", "goes to Daniel Brooks"],
  ])("refuses: %s", (text, problem) => {
    const result = check(text);
    expect(result.status).toBe("wrong");
    expect(result.problems[0]).toContain(problem);
  });

  it("does not call a first visit a known client", () => {
    expect(check("She knows this client well", { pastVisits: 0 }).problems[0]).toContain("no past visits");
    expect(check("New to this client", { pastVisits: 0 }).status).toBe("checked");
    expect(check("Has not visited this client before", { pastVisits: 0 }).status).toBe("checked");
  });

  it("leaves opinions alone, and numbers that are not facts about the match", () => {
    for (const text of ["Best fit for the client", "Covers 2-3 visits that day", "Closer than Ben Carter, says Daniel Brooks", ""]) {
      expect(check(text)).toEqual({ status: "nothing_to_check", problems: [] });
    }
  });
});

describe("checked reasons in a plan", () => {
  const app = createApp();
  let sandboxId: string;
  let auth: Record<string, string>;
  beforeAll(async () => {
    await startTestDb();
    ({ sandboxId, auth } = await newSession());
  });
  afterAll(async () => {
    setModelOverride(undefined);
    await stopTestDb();
  });

  const propose = (reason: string, visitCode: string) => ({ tools: [{ name: "submit_proposal", input: { summary: "Cover one visit", changes: [{ kind: "assign", visitCode, caregiverCode: "CG-02", reason }] } }] });
  const ask = async () => parseEvents((await request(app).post("/api/requests").set(auth).send({ text: "Cover the first visit" }).expect(200)).text);

  it("sends a made-up fact back to the AI, which corrects it", async () => {
    const [visit] = await priyaVisitsTomorrow(sandboxId);
    setModelOverride(scriptedModel([propose("Daniel Brooks: 0.1 km away", visit.code), propose("Daniel Brooks: free then", visit.code)]));
    const before = await Proposal.countDocuments();
    const events = await ask();
    expect(events.map((e) => e.summary).filter(Boolean)).toEqual(expect.arrayContaining(["1 reason does not match the records; correcting it"]));
    expect(await Proposal.countDocuments()).toBe(before + 1);
    const saved = await Proposal.findById(events.find((e) => e.type === "proposal").proposalId).lean();
    expect(saved?.changes[0]).toMatchObject({ reasons: ["Daniel Brooks: free then"], reasonCheck: { status: "nothing_to_check", problems: [] } });
    expect(saved?.changes[0].facts).toMatch(/^Daniel Brooks: [\d.]+ km away, new to this client, [\d.]+ hours left that week$/);
  });

  it("does not loop: a second wrong reason is saved, but marked", async () => {
    const [visit] = await priyaVisitsTomorrow(sandboxId);
    setModelOverride(scriptedModel([propose("Daniel Brooks: 0.1 km away", visit.code)]));
    const events = await ask();
    const saved = await Proposal.findById(events.find((e) => e.type === "proposal").proposalId).lean();
    expect(saved?.changes[0].reasonCheck?.status).toBe("wrong");
    expect(saved?.changes[0].reasonCheck?.problems[0]).toContain('says "0.1 km"');
  });

  it("replaces the AI's reason when the coordinator picks someone else, and keeps it when nothing changed", async () => {
    const [visit] = await priyaVisitsTomorrow(sandboxId);
    const plan = await submitProposal(sandboxId, null, "Cover", [{ kind: "assign", visitCode: visit.code, caregiverCode: "CG-02", reasons: ["Daniel Brooks is the best fit"] }]);
    if (!plan.ok) throw new Error("expected ok");
    const url = `/api/proposals/${plan.proposal._id}/changes/${plan.proposal.changes[0]._id}`;
    const same = await request(app).put(url).set(auth).send({ caregiverCode: "CG-02" }).expect(200);
    expect(same.body.data.changes[0].reasons).toEqual(["Daniel Brooks is the best fit"]);
    const edited = await request(app).put(url).set(auth).send({ caregiverCode: "CG-03" }).expect(200);
    expect(edited.body.data.changes[0].reasons).toEqual(["You changed the caregiver."]);
    expect(edited.body.data.changes[0].facts).toContain("Grace Okafor: ");
  });

  it("never calls a planned visit a past visit", async () => {
    const [visit] = await priyaVisitsTomorrow(sandboxId);
    const { _id, ...copy } = visit;
    await Visit.create({ ...copy, code: "V-9001", caregiverCode: "CG-02", start: atDenver("2026-12-20", "08:00"), end: atDenver("2026-12-20", "10:00") });
    const [daniel] = (await findCandidatesForVisit(sandboxId, { ...toVisitFacts(visit as any), caregiverId: null })).filter((c) => c.caregiverId === "CG-02");
    expect(daniel.facts).toContain("already scheduled with this client");
    expect(daniel.facts).not.toContain("past visit");
  });
});
