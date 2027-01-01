import { Proposal, ProposalDoc, ProposedChangeDoc } from "../src/models/proposal.model";
import { Visit } from "../src/models/visit.model";
import { Authorization } from "../src/models/authorization.model";
import { AgentEvent } from "../src/services/agent/events";
import { Weekday } from "../src/services/scheduling/types";
import { dayRangeOfDate, denverDate, denverTime, wallMinutes, weekdayOf } from "../src/utils/time";

// ---------------------------------------------------------------------------
// What a good answer looks like, checked by code against the saved proposal.
// Each check returns null when it passes, or a short reason when it fails.
//
// A check must be able to FAIL: tests/evals.test.ts runs an agent that does nothing, and one that
// always gives the same four plans, and makes sure neither of them scores points it did not earn.
// ---------------------------------------------------------------------------

/** Some of one caregiver's visits on one day ("until" = only visits that start before this time). */
export interface VisitsOf {
  caregiverCode: string;
  date: string;
  until?: string;
}

export type Check =
  | { kind: "proposal" }
  | { kind: "noProposal" }
  | { kind: "asked"; mentions?: string[] }
  // The coordinator is told something (an answer or a question) that mentions at least one of these words.
  | { kind: "tells"; anyOf: string[] }
  | { kind: "usesNoTools" }
  // Exactly these visits go to another caregiver, and nothing else changes.
  | { kind: "coversExactly"; visitsOf: VisitsOf[] }
  // One change only: this client's visit on this day is cancelled, or moved to one of these slots.
  | { kind: "cancels"; clientCode: string; date: string }
  | { kind: "moves"; clientCode: string; from: string; to: string; start: string; end: string }
  // One new visit for this client, on one of these days, inside this window, this long.
  | { kind: "adds"; clientCode: string; dates: string[]; minutes: number; window: [string, string] }
  // Only new visits for this client, only on these weekdays, only inside this window, using at least this many units.
  | { kind: "builds"; clientCode: string; days: Weekday[]; window: [string, string]; minUnits: number }
  | { kind: "gives"; caregiverCode: string; atLeast: number }
  | { kind: "allRulesPass" }
  | { kind: "unitsWithinAuthorization"; authorizationCode: string };

export interface RunOutcome {
  sandboxId: string;
  today: string;
  events: AgentEvent[];
  proposal: ProposalDoc | null;
  toolCalls: string[];
}

export async function loadOutcome(sandboxId: string, today: string, events: AgentEvent[], toolCalls: string[] = []): Promise<RunOutcome> {
  const saved = events.find((e): e is Extract<AgentEvent, { type: "proposal" }> => e.type === "proposal");
  const proposal = saved ? await Proposal.findById(saved.proposalId).lean<ProposalDoc>() : null;
  return { sandboxId, today, events, proposal, toolCalls };
}

const questionOf = (events: AgentEvent[]) => events.find((e): e is Extract<AgentEvent, { type: "question" }> => e.type === "question");

/** The one change of a plan, or why there is not exactly one. */
function onlyChange(proposal: ProposalDoc): ProposedChangeDoc | string {
  return proposal.changes.length === 1 ? proposal.changes[0] : `expected 1 change, got ${proposal.changes.length}`;
}

const isInside = (start: Date, end: Date, [from, to]: [string, string]) => denverTime(start) >= from && denverTime(end) <= to;
const describe = (start: Date, end: Date) => `${denverDate(start)} ${denverTime(start)}-${denverTime(end)}`;

async function checkCover(visitsOf: VisitsOf[], { sandboxId }: RunOutcome, proposal: ProposalDoc): Promise<string | null> {
  const expected = new Map<string, string>();
  for (const { caregiverCode, date, until } of visitsOf) {
    const day = dayRangeOfDate(date);
    const visits = await Visit.find({ sandboxId, caregiverCode, status: "scheduled", start: { $gte: day.from, $lt: day.to } }).lean();
    visits.filter((v) => !until || denverTime(v.start) < until).forEach((v) => expected.set(v.code, caregiverCode));
  }
  if (expected.size === 0) return "this check has no visits to look at, so it proves nothing";
  const handled = new Set<string>();
  for (const change of proposal.changes) {
    const code = change.before?.visitCode ?? "a new visit";
    if (!expected.has(code)) return `${code} should not have changed`;
    if (change.kind === "cancel") return `${code} was cancelled instead of covered`;
    if (!change.after?.caregiverCode) return `${code} was left open, but someone is free`;
    if (change.after.caregiverCode === expected.get(code)) return `${code} still has the same caregiver`;
    if (change.before!.start.getTime() !== change.after.start.getTime()) return `${code} was moved to another time`;
    handled.add(code);
  }
  const missed = [...expected.keys()].filter((code) => !handled.has(code));
  return missed.length ? `not covered: ${missed.join(", ")}` : null;
}

function checkMove(check: Extract<Check, { kind: "moves" }>, proposal: ProposalDoc): string | null {
  const change = onlyChange(proposal);
  if (typeof change === "string") return change;
  const { before, after } = change;
  if (change.kind !== "move" || !before || !after) return `expected a move, got ${change.kind}`;
  if (before.clientCode !== check.clientCode) return `moved a visit of ${before.clientCode}`;
  if (denverDate(before.start) !== check.from) return `moved the visit of ${denverDate(before.start)}`;
  const wanted = `${check.to} ${check.start}-${check.end}`;
  return describe(after.start, after.end) === wanted ? null : `moved to ${describe(after.start, after.end)}, expected ${wanted}`;
}

function checkAdd(check: Extract<Check, { kind: "adds" }>, proposal: ProposalDoc): string | null {
  const change = onlyChange(proposal);
  if (typeof change === "string") return change;
  const { after } = change;
  if (change.kind !== "create" || !after) return `expected a new visit, got ${change.kind}`;
  if (after.clientCode !== check.clientCode) return `added a visit for ${after.clientCode}`;
  const minutes = wallMinutes(after.start, after.end);
  if (minutes !== check.minutes) return `the visit is ${minutes} minutes, expected ${check.minutes}`;
  const right = check.dates.includes(denverDate(after.start)) && isInside(after.start, after.end, check.window);
  return right ? null : `added at ${describe(after.start, after.end)}, expected ${check.dates.join(" or ")} between ${check.window.join(" and ")}`;
}

function checkBuild(check: Extract<Check, { kind: "builds" }>, proposal: ProposalDoc): string | null {
  for (const { kind, after } of proposal.changes) {
    if (kind !== "create" || !after) return `expected only new visits, got ${kind}`;
    if (after.clientCode !== check.clientCode) return `added a visit for ${after.clientCode}`;
    if (!check.days.includes(weekdayOf(after.start))) return `a visit is on a ${weekdayOf(after.start)}`;
    if (!isInside(after.start, after.end, check.window)) return `a visit is at ${describe(after.start, after.end)}, outside ${check.window.join("-")}`;
  }
  const units = proposal.changes.reduce((sum, c) => sum + (c.after?.units ?? 0), 0);
  return units >= check.minUnits ? null : `uses only ${units} units, expected at least ${check.minUnits}`;
}

export async function runCheck(check: Check, outcome: RunOutcome): Promise<string | null> {
  const { proposal } = outcome;
  switch (check.kind) {
    case "proposal":
      return proposal ? null : "no proposal was saved";
    case "noProposal":
      return proposal ? "a proposal was saved but should not have been" : null;
    case "asked": {
      const question = questionOf(outcome.events);
      if (!question) return "the agent did not ask the coordinator";
      const text = `${question.text} ${(question.choices ?? []).join(" ")}`.toLowerCase();
      const missing = (check.mentions ?? []).filter((m) => !text.includes(m.toLowerCase()));
      return missing.length ? `the question did not mention ${missing.join(", ")}` : null;
    }
    case "tells": {
      const question = questionOf(outcome.events);
      const said = outcome.events.flatMap((e) => (e.type === "status" ? [e.text] : [])).concat(question ? [question.text] : []).join(" ").toLowerCase();
      if (!said) return "the coordinator was not told anything";
      return check.anyOf.some((word) => said.includes(word.toLowerCase())) ? null : `the answer does not mention ${check.anyOf.join(" or ")}`;
    }
    case "usesNoTools":
      return outcome.toolCalls.length ? `used ${outcome.toolCalls.join(", ")} for a request it should not handle` : null;
    case "coversExactly":
      return proposal ? checkCover(check.visitsOf, outcome, proposal) : "no proposal was saved";
    case "cancels": {
      if (!proposal) return "no proposal was saved";
      const change = onlyChange(proposal);
      if (typeof change === "string") return change;
      if (change.kind !== "cancel" || !change.before) return `expected a cancellation, got ${change.kind}`;
      const right = change.before.clientCode === check.clientCode && denverDate(change.before.start) === check.date;
      return right ? null : `cancelled ${change.before.clientCode}'s visit on ${denverDate(change.before.start)}`;
    }
    case "moves":
      return proposal ? checkMove(check, proposal) : "no proposal was saved";
    case "adds":
      return proposal ? checkAdd(check, proposal) : "no proposal was saved";
    case "builds":
      return proposal ? checkBuild(check, proposal) : "no proposal was saved";
    case "gives": {
      if (!proposal) return "no proposal was saved";
      const count = proposal.changes.filter((c) => c.after?.caregiverCode === check.caregiverCode).length;
      return count >= check.atLeast ? null : `${check.caregiverCode} gets ${count} visits, expected at least ${check.atLeast}`;
    }
    case "allRulesPass": {
      if (!proposal) return null; // nothing saved, nothing broken
      const broken = proposal.changes.flatMap((c) => c.ruleResults.filter((r) => !r.passed).map((r) => r.message ?? "A rule failed."));
      return broken.length ? broken[0] : null;
    }
    case "unitsWithinAuthorization": {
      if (!proposal) return "no proposal was saved";
      const auth = await Authorization.findOne({ sandboxId: outcome.sandboxId, code: check.authorizationCode }).lean();
      if (!auth) return "authorization not found";
      const used = (await Visit.find({ sandboxId: outcome.sandboxId, authorizationCode: auth.code, status: { $ne: "cancelled" } }).lean()).reduce((s, v) => s + v.units, 0);
      const added = proposal.changes.filter((c) => c.kind === "create" && c.after?.authorizationCode === auth.code).reduce((s, c) => s + (c.after?.units ?? 0), 0);
      return used + added <= auth.totalUnits ? null : `uses ${used + added} of ${auth.totalUnits} units`;
    }
  }
}
