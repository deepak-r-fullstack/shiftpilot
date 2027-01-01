import { Caregiver } from "../../models/caregiver.model";
import { Visit } from "../../models/visit.model";
import { agencyToday } from "../../utils/clock";
import { dayRangeOfDate } from "../../utils/time";
import { Candidate, findCandidates } from "./candidateFinder";
import { loadRuleContext, SiblingVisit } from "./factsLoader";
import { toCaregiverFacts } from "./mappers";
import { RuleContext } from "./ruleChecker";
import { VisitFacts } from "./types";

// Database side of the candidate finder: who in this sandbox could take this visit?
export async function findCandidatesForVisit(
  sandboxId: string,
  visit: VisitFacts,
  options: { siblings?: SiblingVisit[]; exclude?: string[]; limit?: number } = {}
): Promise<Candidate[]> {
  const exclude = new Set((options.exclude ?? []).map((code) => code.toUpperCase()));
  const caregivers = (await Caregiver.find({ sandboxId }).lean()).filter((c) => !exclude.has(c.code)).map(toCaregiverFacts);

  const contexts = new Map<string, RuleContext>();
  await Promise.all(
    caregivers.map(async (caregiver) => {
      contexts.set(caregiver.id, await loadRuleContext(sandboxId, { ...visit, caregiverId: caregiver.id }, options.siblings ?? []));
    })
  );

  const today = dayRangeOfDate(agencyToday()).from;
  const history = await Visit.aggregate<{ _id: string; count: number; past: number }>([
    { $match: { sandboxId, clientCode: visit.clientId, caregiverCode: { $ne: null }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$caregiverCode", count: { $sum: 1 }, past: { $sum: { $cond: [{ $lt: ["$start", today] }, 1, 0] } } } },
  ]);
  const counts = new Map(history.map((row) => [row._id, row]));

  return findCandidates({
    visit,
    caregivers,
    contextFor: (caregiver) => contexts.get(caregiver.id)!,
    visitsWithClient: (code) => counts.get(code)?.count ?? 0,
    pastVisitsWithClient: (code) => counts.get(code)?.past ?? 0,
    limit: options.limit,
  });
}
