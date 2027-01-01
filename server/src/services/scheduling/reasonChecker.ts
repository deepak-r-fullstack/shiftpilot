// ---------------------------------------------------------------------------
// The AI writes one short reason for each change ("3.2 km away, has visited her
// before"). A coordinator approves because of that sentence, so it must be true.
// Plain code reads the facts out of the sentence and compares them with the
// agency's own records. Pure functions: no database, no AI.
// Text with no checkable fact ("best fit") is allowed; it is simply not marked as checked.
// ---------------------------------------------------------------------------

export interface ReasonTruth {
  caregiverName: string | null;
  distanceKm: number;
  pastVisits: number;
  hoursLeftThisWeek: number;
  visitStart: string; // "HH:mm", Denver, after the change
  visitEnd: string;
  oldStart?: string; // before the change, so "moved from 9:00-11:00" is not a mistake
  oldEnd?: string;
  otherCaregiverNames: string[]; // everyone in the agency except the one chosen and the one replaced
}

export interface ReasonClaim {
  kind: "distance" | "history" | "time" | "hours" | "person";
  ok: boolean;
  problem: string | null; // plain words, for the coordinator and for the AI
}

export type ReasonStatus = "checked" | "wrong" | "nothing_to_check";

export interface ReasonCheck {
  status: ReasonStatus;
  problems: string[];
}

const KM_PER_MILE = 1.609;
const NUMBER = "(\\d+(?:\\.\\d+)?)";
const DISTANCE = new RegExp(`((?:within|under|less than|below)\\s+)?${NUMBER}\\s*(km|kms|kilomet(?:er|re)s?|mi|miles?)\\b`, "gi");
const PAST_VISITS = /(\d+)\s+(?:past|previous|prior|earlier)\s+visits?/gi;
const IS_NEW = /\bnew to (?:this|the|her|his|their) ?(?:client)?|\bnever (?:visited|worked with|met|seen)|\bno (?:past|previous|prior) visits?|\bhas(?:n't| not) (?:visited|worked with|met|seen)/i;
const IS_KNOWN = /\b(?:visited|worked with|cared for|seen|helped)\b[^.,;]{0,40}\bbefore\b|\b(?:already )?knows? (?:this|the) client|\bfamiliar (?:face|caregiver)|\b(?:usual|regular) caregiver/i;
const HOURS_LEFT = new RegExp(`${NUMBER}\\s*(?:spare |free )?hours?\\s+(?:left|to spare|free|available|spare)`, "gi");
const TIME_RANGE = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:–|—|-|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi;

const minutesOf = (hhmm: string) => {
  const [hour, minute] = hhmm.split(":").map(Number);
  return hour * 60 + minute;
};

function checkDistances(text: string, truth: ReasonTruth): ReasonClaim[] {
  return [...text.matchAll(DISTANCE)].map(([said, limit, amount, unit]) => {
    const inMiles = unit.toLowerCase().startsWith("mi");
    const km = Number(amount) * (inMiles ? KM_PER_MILE : 1);
    // "3 km" may mean 2.5 to 3.5; "3.2 km" must be 3.2. A little extra room covers our own rounding.
    const decimals = amount.split(".")[1]?.length ?? 0;
    const room = 0.5 * 10 ** -decimals * (inMiles ? KM_PER_MILE : 1) + 0.05;
    const ok = limit ? truth.distanceKm <= km + 0.05 : Math.abs(truth.distanceKm - km) <= room;
    return { kind: "distance", ok, problem: ok ? null : `It says "${said.trim()}", but the records say ${truth.distanceKm} km.` };
  });
}

const visitsText = (count: number) => (count === 0 ? "no past visits with this client" : `${count} past visit${count === 1 ? "" : "s"} with this client`);

function checkHistory(text: string, truth: ReasonTruth): ReasonClaim[] {
  const claims: ReasonClaim[] = [...text.matchAll(PAST_VISITS)].map(([said, count]) => {
    const ok = Number(count) === truth.pastVisits;
    return { kind: "history", ok, problem: ok ? null : `It says "${said}", but the records say ${visitsText(truth.pastVisits)}.` };
  });
  if (claims.length > 0) return claims;
  if (IS_NEW.test(text)) {
    const ok = truth.pastVisits === 0;
    return [{ kind: "history", ok, problem: ok ? null : `It says the client is new to them, but the records say ${visitsText(truth.pastVisits)}.` }];
  }
  if (IS_KNOWN.test(text)) {
    const ok = truth.pastVisits > 0;
    return [{ kind: "history", ok, problem: ok ? null : `It says they know this client, but the records say ${visitsText(0)}.` }];
  }
  return [];
}

function checkHours(text: string, truth: ReasonTruth): ReasonClaim[] {
  return [...text.matchAll(HOURS_LEFT)].map(([said, hours]) => {
    const ok = Math.abs(Number(hours) - truth.hoursLeftThisWeek) <= 0.5;
    return { kind: "hours", ok, problem: ok ? null : `It says "${said}", but the records say ${truth.hoursLeftThisWeek} hours are left this week.` };
  });
}

/** Every way a written time can be read: "1:00" without am or pm may be 01:00 or 13:00. */
function readings(hour: string, minute: string | undefined, half: string | undefined): number[] {
  const h = Number(hour);
  const m = Number(minute ?? 0);
  if (h > 24 || m > 59) return [];
  if (half) return [((h % 12) + (half.toLowerCase() === "pm" ? 12 : 0)) * 60 + m];
  return h < 12 ? [h * 60 + m, (h + 12) * 60 + m] : [h * 60 + m];
}

function checkTimes(text: string, truth: ReasonTruth): ReasonClaim[] {
  const windows = [[truth.visitStart, truth.visitEnd]];
  if (truth.oldStart && truth.oldEnd) windows.push([truth.oldStart, truth.oldEnd]);
  return [...text.matchAll(TIME_RANGE)].flatMap(([said, h1, m1, half1, h2, m2, half2]) => {
    // "2-3 visits" or "20-30 km" is not a time: a time has minutes or am/pm.
    if (!m1 && !m2 && !half1 && !half2) return [];
    const starts = readings(h1, m1, half1 ?? half2).concat(half1 ? [] : readings(h1, m1, undefined));
    const ends = readings(h2, m2, half2);
    // "Free 8:00-12:00" is right for a 9:00-11:00 visit: the free time only has to cover the visit.
    const ok = windows.some(([from, to]) => starts.some((s) => ends.some((e) => s <= minutesOf(from) && e >= minutesOf(to) && e > s)));
    return [{ kind: "time" as const, ok, problem: ok ? null : `It says "${said.trim()}", but the visit is ${truth.visitStart}–${truth.visitEnd}.` }];
  });
}

function checkPerson(text: string, truth: ReasonTruth): ReasonClaim[] {
  const lower = text.toLowerCase();
  if (!truth.caregiverName || lower.includes(truth.caregiverName.toLowerCase())) return [];
  const other = truth.otherCaregiverNames.find((name) => lower.includes(name.toLowerCase()));
  return other ? [{ kind: "person", ok: false, problem: `It is about ${other}, but the visit goes to ${truth.caregiverName}.` }] : [];
}

/** Compares every fact in the reason with the records. */
export function checkReason(text: string, truth: ReasonTruth): ReasonCheck {
  const claims = [checkDistances, checkHistory, checkHours, checkTimes, checkPerson].flatMap((check) => check(text, truth));
  const problems = claims.flatMap((claim) => (claim.problem ? [claim.problem] : []));
  return { status: problems.length > 0 ? "wrong" : claims.length > 0 ? "checked" : "nothing_to_check", problems };
}
