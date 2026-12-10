import { Request, Response } from "express";
import { BadRequestError, RuleBreakError } from "../helpers/errors";
import { atDenver, denverDate, denverTime, addDays } from "../utils/time";
import { resolveChange } from "../services/scheduling/changeChecker";
import { z } from "zod";
import { successResponseWithData } from "../helpers/response";
import { getSandboxId, getSession } from "../middlewares/sandbox.middleware";
import { applyProposal, describeGuard, refreshGuardStatus, undoHere } from "../services/proposals/apply.service";
import { wake } from "../services/integrations/agentGuard.client";
import { startRecording } from "../services/integrations/agentReplay";
import { approveAll, candidatesForChange, decideChange, editChange, getProposal, submitProposal } from "../services/proposals/proposal.service";

export const scheduleMoveSchema = z.object({
  visitCode: z.string().trim().min(1).max(20),
  caregiverCode: z.string().trim().min(1).max(20).nullable(),
  date: z.string().date(),
  expectedVersion: z.number().int().nonnegative(),
}).strict();

export async function proposeScheduleMove(_req: Request, res: Response) {
  const sandboxId = getSandboxId(res);
  const { date, ...target } = res.locals.body as z.infer<typeof scheduleMoveSchema>;
  const assignment = { kind: "assign" as const, ...target };
  const { before, after } = await resolveChange(sandboxId, assignment);
  const original = before!;
  const sameDay = date === denverDate(original.start);
  if (sameDay && original.caregiverCode === after.caregiverCode) throw new BadRequestError("Choose another caregiver or day.");

  // Preserve each Denver clock time, including the end date of an overnight visit.
  const dayOffset = (Date.parse(denverDate(original.end)) - Date.parse(denverDate(original.start))) / 86400000;
  const onDate = (day: string, originalTime: Date) => {
    const time = denverTime(originalTime);
    const instant = atDenver(day, time);
    if (denverTime(instant) !== time) throw new BadRequestError("That time does not exist on the selected day. Choose another day.");
    return instant.toISOString();
  };
  const change = sameDay ? assignment : { ...target, kind: "move" as const, start: onDate(date, original.start), end: onDate(addDays(date, dayOffset), original.end) };
  const result = await submitProposal(sandboxId, null, `Schedule change for visit ${target.visitCode}`, [change]);
  if (!result.ok) throw new RuleBreakError(result.failures[0].messages[0], { ruleResults: result.failures[0].results });
  return successResponseWithData(res, "Schedule change ready for review.", result.proposal);
}

export const approveAllSchema = z.object({ changeIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(200).optional() });

export const decisionSchema = z.object({ decision: z.enum(["approve", "reject"]) });

export const editChangeSchema = z
  .object({
    caregiverCode: z.string().trim().max(20).nullable().optional(),
    start: z.string().datetime({ offset: true }).optional(),
    end: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((edit) => Boolean(edit.start) === Boolean(edit.end), { message: "Give both a start and an end time." });

export async function getProposalById(req: Request, res: Response) {
  return successResponseWithData(res, "Plan.", await getProposal(getSandboxId(res), req.params.id));
}

export async function decide(req: Request, res: Response) {
  const { decision } = res.locals.body as z.infer<typeof decisionSchema>;
  const proposal = await decideChange(getSandboxId(res), req.params.id, req.params.changeId, decision);
  return successResponseWithData(res, decision === "approve" ? "Change approved." : "Change rejected.", proposal);
}

export async function approveAllChanges(req: Request, res: Response) {
  const { changeIds } = res.locals.body as z.infer<typeof approveAllSchema>;
  return successResponseWithData(res, "Open changes approved.", await approveAll(getSandboxId(res), req.params.id, changeIds));
}

export async function edit(req: Request, res: Response) {
  const input = res.locals.body as z.infer<typeof editChangeSchema>;
  const proposal = await editChange(getSandboxId(res), req.params.id, req.params.changeId, input);
  return successResponseWithData(res, "Change updated. Every rule still passes.", proposal);
}

export async function getCandidates(req: Request, res: Response) {
  return successResponseWithData(res, "Who could take this visit.", await candidatesForChange(getSandboxId(res), req.params.id, req.params.changeId));
}

export async function apply(req: Request, res: Response) {
  const { coordinator, sandbox } = getSession(res);
  const sandboxId = getSandboxId(res);
  const current = await getProposal(sandboxId, req.params.id);
  const recorder = current.status === "draft" ? startRecording(`Apply: ${current.summary}`, sandbox.label) : null;
  const proposal = await applyProposal(sandboxId, req.params.id, coordinator.email, recorder);
  return successResponseWithData(res, "Plan sent.", { proposal, guard: describeGuard(proposal) });
}

export async function getGuardStatus(req: Request, res: Response) {
  const proposal = await refreshGuardStatus(getSandboxId(res), req.params.id);
  return successResponseWithData(res, "Plan status.", { proposal, guard: describeGuard(proposal) });
}

export async function wakeAgentGuard(_req: Request, res: Response) {
  void wake();
  return successResponseWithData(res, "Waking the safety layer.", { ok: true });
}

export async function undo(req: Request, res: Response) {
  const proposal = await undoHere(getSandboxId(res), req.params.id);
  return successResponseWithData(res, "Plan undone. Every visit is back.", { proposal, guard: describeGuard(proposal) });
}
