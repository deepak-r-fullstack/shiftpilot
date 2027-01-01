import { Caregiver } from "../../models/caregiver.model";
import { Client } from "../../models/client.model";
import { Visit } from "../../models/visit.model";
import { agencyToday } from "../../utils/clock";
import { haversineKm } from "../../utils/geo";
import { dayRangeOfDate, denverTime, wallMinutes, weekKey, weekRange } from "../../utils/time";
import { historyText } from "./candidateFinder";
import { VisitShape } from "./changeChecker";
import { checkReason, ReasonCheck, ReasonTruth } from "./reasonChecker";

// ---------------------------------------------------------------------------
// The true facts behind each change, looked up from the agency's own records:
// how far the caregiver lives, how often they visited this client, hours left.
// They are shown next to the AI's reason, and the reason is checked against them.
// A whole plan (up to ~75 visits) is looked up together, in four queries.
// ---------------------------------------------------------------------------

export interface FactsInput {
  before: VisitShape | null;
  after: VisitShape | null;
  reasons: string[];
}

export interface ChangeFacts {
  facts: string; // written by code, never by the AI; empty for a cancelled or open visit
  reasonCheck: ReasonCheck;
}

const NOTHING: ReasonCheck = { status: "nothing_to_check", problems: [] };

/** When "past visits" end: the start of the agency's today. */
export const startOfToday = () => dayRangeOfDate(agencyToday()).from;

export async function loadChangeFacts(sandboxId: string, changes: FactsInput[]): Promise<ChangeFacts[]> {
  const active = changes.filter((c) => c.after && c.after.status !== "cancelled" && c.after.caregiverCode);
  if (active.length === 0) return changes.map(() => ({ facts: "", reasonCheck: NOTHING }));
  const codes = [...new Set(active.map((c) => c.after!.caregiverCode!))];
  const clientCodes = [...new Set(active.map((c) => c.after!.clientCode))];
  const starts = active.map((c) => c.after!.start.getTime());
  const weeks = { from: weekRange(new Date(Math.min(...starts))).from, to: weekRange(new Date(Math.max(...starts))).to };

  const [caregivers, clients, history, booked] = await Promise.all([
    Caregiver.find({ sandboxId }, { code: 1, name: 1, homeLocation: 1, maxHoursPerWeek: 1 }).lean(),
    Client.find({ sandboxId, code: { $in: clientCodes } }, { code: 1, location: 1 }).lean(),
    Visit.aggregate<{ _id: { caregiver: string; client: string }; past: number; planned: number }>([
      { $match: { sandboxId, caregiverCode: { $in: codes }, clientCode: { $in: clientCodes }, status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: { caregiver: "$caregiverCode", client: "$clientCode" },
          past: { $sum: { $cond: [{ $lt: ["$start", startOfToday()] }, 1, 0] } },
          planned: { $sum: { $cond: [{ $lt: ["$start", startOfToday()] }, 0, 1] } },
        },
      },
    ]),
    Visit.find({ sandboxId, caregiverCode: { $in: codes }, status: { $ne: "cancelled" }, start: { $gte: weeks.from, $lt: weeks.to } }, { code: 1, caregiverCode: 1, start: 1, end: 1 }).lean(),
  ]);

  const caregiverBy = new Map(caregivers.map((c) => [c.code, c]));
  const clientBy = new Map(clients.map((c) => [c.code, c]));
  const historyBy = new Map(history.map((h) => [`${h._id.caregiver}|${h._id.client}`, h]));

  // Minutes each caregiver works in each week once the whole plan is applied.
  const changed = new Set(changes.map((c) => c.before?.visitCode).filter(Boolean));
  const minutes = new Map<string, number>();
  const addMinutes = (caregiver: string, start: Date, end: Date) => {
    const key = `${caregiver}|${weekKey(start)}`;
    minutes.set(key, (minutes.get(key) ?? 0) + wallMinutes(start, end));
  };
  booked.filter((v) => !changed.has(v.code)).forEach((v) => addMinutes(v.caregiverCode!, v.start, v.end));
  active.forEach((c) => addMinutes(c.after!.caregiverCode!, c.after!.start, c.after!.end));

  return changes.map(({ before, after, reasons }) => {
    const caregiver = after?.caregiverCode ? caregiverBy.get(after.caregiverCode) : undefined;
    const client = after ? clientBy.get(after.clientCode) : undefined;
    if (!after || after.status === "cancelled" || !caregiver || !client) return { facts: "", reasonCheck: NOTHING };

    const past = historyBy.get(`${caregiver.code}|${client.code}`);
    const replaced = before?.caregiverCode;
    const truth: ReasonTruth = {
      caregiverName: caregiver.name,
      distanceKm: haversineKm(caregiver.homeLocation, client.location),
      pastVisits: past?.past ?? 0,
      hoursLeftThisWeek: Math.max(0, Math.round((caregiver.maxHoursPerWeek - (minutes.get(`${caregiver.code}|${weekKey(after.start)}`) ?? 0) / 60) * 10) / 10),
      visitStart: denverTime(after.start),
      visitEnd: denverTime(after.end),
      oldStart: before ? denverTime(before.start) : undefined,
      oldEnd: before ? denverTime(before.end) : undefined,
      otherCaregiverNames: caregivers.filter((c) => c.code !== caregiver.code && c.code !== replaced).map((c) => c.name),
    };
    return {
      facts: `${caregiver.name}: ${truth.distanceKm} km away, ${historyText(truth.pastVisits, past?.planned ?? 0)}, ${truth.hoursLeftThisWeek} hours left that week`,
      reasonCheck: checkReason(reasons.join(" "), truth),
    };
  });
}
