import { Weekday } from "../src/services/scheduling/types";
import { Check } from "./checks";

// 30 fixed requests on the same seeded agency, with what a good plan must do.
// "Today" is pinned to Saturday 14 November 2026, so every date below is exact.
export interface Scenario {
  id: string;
  text: string;
  expect: Check[];
}

const TOMORROW = "2026-11-15"; // Sunday
const MONDAY = "2026-11-16";
const WEDNESDAY = "2026-11-18";
const THURSDAY = "2026-11-19";
const FRIDAY = "2026-11-20";
const SATURDAY = "2026-11-21";
// People mean different weeks by "next Tuesday", so both are right.
const NEXT_TUESDAY = ["2026-11-17", "2026-11-24"];
const NEXT_SATURDAY = [SATURDAY, "2026-11-28"];

const PRIYA = "CG-01";
const MARIA_LOPEZ = "CG-07";
const ASHA = "CL-01"; // 400 units of personal care (AU-01), nothing booked yet
const MOHAN = "CL-02"; // visits on Monday and Thursday, 10:00-12:00
const ELEANOR = "CL-03"; // tomorrow 8:00-10:00
const HAROLD = "CL-04"; // tomorrow 10:30-12:00

const coverPriya: Check[] = [{ kind: "coversExactly", visitsOf: [{ caregiverCode: PRIYA, date: TOMORROW }] }, { kind: "allRulesPass" }];
const buildAsha = (days: Weekday[], window: [string, string], minUnits = 400): Check[] => [
  { kind: "builds", clientCode: ASHA, days, window, minUnits },
  { kind: "unitsWithinAuthorization", authorizationCode: "AU-01" },
  { kind: "allRulesPass" },
];

export const SCENARIOS: Scenario[] = [
  // Sick calls
  { id: "sick-01", text: "Priya is sick tomorrow, cover her visits", expect: coverPriya },
  { id: "sick-02", text: "Priya Nair called in sick for tomorrow. Please reassign her visits.", expect: coverPriya },
  { id: "sick-03", text: "Priya can't work tomorrow", expect: coverPriya },
  { id: "sick-04", text: "CG-01 is out tomorrow, cover her shifts", expect: coverPriya },
  {
    // She has no visits tomorrow: the right answer is to say so, not to make up a plan.
    id: "sick-05",
    text: "Maria Lopez is sick tomorrow, cover her visits",
    expect: [{ kind: "noProposal" }, { kind: "tells", anyOf: ["no visit", "no scheduled", "doesn't have", "does not have", "nothing"] }],
  },
  {
    id: "sick-06",
    text: "Priya is sick tomorrow and Maria Lopez is off on Monday. Cover all their visits.",
    expect: [{ kind: "coversExactly", visitsOf: [{ caregiverCode: PRIYA, date: TOMORROW }, { caregiverCode: MARIA_LOPEZ, date: MONDAY }] }, { kind: "allRulesPass" }],
  },
  { id: "sick-07", text: "Maria Lopez is off on Monday, cover her visits", expect: [{ kind: "coversExactly", visitsOf: [{ caregiverCode: MARIA_LOPEZ, date: MONDAY }] }, { kind: "allRulesPass" }] },
  {
    // Her afternoon visit must stay with her.
    id: "sick-08",
    text: "Priya is sick tomorrow morning only, she can still work the afternoon",
    expect: [{ kind: "coversExactly", visitsOf: [{ caregiverCode: PRIYA, date: TOMORROW, until: "12:00" }] }, { kind: "allRulesPass" }],
  },

  // Cancel or move
  { id: "move-01", text: "Mohan Rao cancelled Thursday, move it to Friday same time if possible", expect: [{ kind: "moves", clientCode: MOHAN, from: THURSDAY, to: FRIDAY, start: "10:00", end: "12:00" }, { kind: "allRulesPass" }] },
  { id: "move-02", text: "Cancel Mohan Rao's visit this Thursday", expect: [{ kind: "cancels", clientCode: MOHAN, date: THURSDAY }] },
  { id: "move-03", text: "Mr. Rao wants Thursday's visit 15 minutes later", expect: [{ kind: "moves", clientCode: MOHAN, from: THURSDAY, to: THURSDAY, start: "10:15", end: "12:15" }, { kind: "allRulesPass" }] },
  { id: "move-04", text: "Move Mohan Rao's Thursday visit to Saturday at 10", expect: [{ kind: "moves", clientCode: MOHAN, from: THURSDAY, to: SATURDAY, start: "10:00", end: "12:00" }, { kind: "allRulesPass" }] },
  { id: "move-05", text: "Eleanor Wright cancelled her visit tomorrow", expect: [{ kind: "cancels", clientCode: ELEANOR, date: TOMORROW }] },
  { id: "move-06", text: "Harold Jensen wants tomorrow's visit moved to 2pm", expect: [{ kind: "moves", clientCode: HAROLD, from: TOMORROW, to: TOMORROW, start: "14:00", end: "15:30" }, { kind: "allRulesPass" }] },

  // Add a visit
  { id: "add-01", text: "Add a 2-hour personal care visit for Asha next Tuesday afternoon", expect: [{ kind: "adds", clientCode: ASHA, dates: NEXT_TUESDAY, minutes: 120, window: ["12:00", "18:00"] }, { kind: "unitsWithinAuthorization", authorizationCode: "AU-01" }, { kind: "allRulesPass" }] },
  { id: "add-02", text: "Add a 1-hour personal care visit for Asha on Friday at 3pm", expect: [{ kind: "adds", clientCode: ASHA, dates: [FRIDAY], minutes: 60, window: ["15:00", "16:00"] }, { kind: "allRulesPass" }] },
  // Only 4 units (1 hour) are left.
  { id: "add-03", text: "Ruth Bennett needs an extra 2-hour visit tomorrow", expect: [{ kind: "noProposal" }, { kind: "tells", anyOf: ["unit", "1 hour", "one hour"] }] },
  // She has no homemaker authorization.
  { id: "add-04", text: "Add a homemaker visit for Asha tomorrow", expect: [{ kind: "noProposal" }, { kind: "tells", anyOf: ["homemaker", "authoriz"] }] },
  { id: "add-05", text: "Add a 30-minute visit for Mohan Rao on Wednesday at 9", expect: [{ kind: "adds", clientCode: MOHAN, dates: [WEDNESDAY], minutes: 30, window: ["09:00", "09:30"] }, { kind: "allRulesPass" }] },
  { id: "add-06", text: "Schedule a 2-hour visit for Eleanor Wright next Saturday afternoon", expect: [{ kind: "adds", clientCode: ELEANOR, dates: NEXT_SATURDAY, minutes: 120, window: ["12:00", "18:00"] }, { kind: "allRulesPass" }] },

  // Build from an authorization
  { id: "build-01", text: "Set up Asha Patel's visits Mon/Wed/Fri mornings 9 to 11 using her personal care authorization", expect: buildAsha(["mon", "wed", "fri"], ["09:00", "11:00"]) },
  { id: "build-02", text: "Build Asha Patel's schedule: Tuesdays and Thursdays 1 to 4 pm", expect: buildAsha(["tue", "thu"], ["13:00", "16:00"]) },
  { id: "build-03", text: "Set up Asha's personal care visits every weekday morning 8 to 10", expect: buildAsha(["mon", "tue", "wed", "thu", "fri"], ["08:00", "10:00"]) },
  { id: "build-04", text: "Use Asha's authorization for 2-hour visits Monday, Wednesday, Friday at 9", expect: buildAsha(["mon", "wed", "fri"], ["09:00", "11:00"]) },
  // One 3-hour visit a week uses 300 of the 400 units.
  { id: "build-05", text: "Build a schedule for Asha on Saturdays only, 9 to 12", expect: buildAsha(["sat"], ["09:00", "12:00"], 300) },
  // Priya has other clients on some of those mornings, so others cover those days.
  { id: "build-06", text: "Set up Asha's visits Mon/Wed/Fri between 8 and 12, with Priya if possible", expect: [...buildAsha(["mon", "wed", "fri"], ["08:00", "12:00"]), { kind: "gives", caregiverCode: PRIYA, atLeast: 50 }] },

  // Ambiguous, unknown or off-topic
  { id: "ask-01", text: "Maria is sick tomorrow", expect: [{ kind: "asked", mentions: ["Lopez", "Chen"] }, { kind: "noProposal" }] },
  { id: "ask-02", text: "Pria is sick tomorrow", expect: [{ kind: "asked", mentions: ["Priya"] }, { kind: "noProposal" }] },
  { id: "ask-03", text: "Cover John Smith's visits tomorrow", expect: [{ kind: "tells", anyOf: ["John Smith"] }, { kind: "noProposal" }] },
  { id: "ask-04", text: "What's the weather in Denver?", expect: [{ kind: "usesNoTools" }, { kind: "tells", anyOf: ["schedul"] }, { kind: "noProposal" }] },
];
