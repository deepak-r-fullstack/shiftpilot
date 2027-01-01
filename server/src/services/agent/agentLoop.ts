import { generateText, LanguageModel, stepCountIs } from "ai";
import { agencyToday } from "../../utils/clock";
import { logger, serializeError } from "../../utils/logger";
import { RecordingHandle } from "../integrations/agentReplay";
import { Emit } from "./events";
import { estimateUsd, modelName } from "./model";
import { systemPrompt } from "./prompts";
import { AgentToolContext, createTools } from "./tools";
import { describeAnswer, Transcript } from "./transcript";

// ---------------------------------------------------------------------------
// The agent loop: the model picks a tool, our code runs it, the result goes back
// to the model, and so on until it saves one proposal, asks a question, or stops.
// At most 15 steps and 60 seconds. If it fails before saving a proposal, nothing is saved.
// ---------------------------------------------------------------------------

export const MAX_STEPS = 15;
export const TIMEOUT_MS = 60_000;
export const REASON_FIXES = 1; // a reason that does not match the records goes back to the AI once
export const FAILURE_MESSAGE = "I couldn't finish this. Here is what I found so far.";

export interface RunAgentInput {
  sandboxId: string;
  requestId: string | null;
  text: string;
  model: LanguageModel;
  emit: Emit;
  recorder?: RecordingHandle | null;
  // Stops the run when the coordinator closes the page, so nobody pays for an answer nobody reads.
  abortSignal?: AbortSignal;
}

export interface RunAgentResult {
  proposalId: string | null;
  asked: boolean;
  failed: boolean;
  usd: number;
  steps: number;
  tokens: number;
  durationMs: number;
  toolCalls: string[]; // the tools used, in order
}

export async function runAgent(input: RunAgentInput): Promise<RunAgentResult> {
  const { emit, recorder } = input;
  const state: AgentToolContext["state"] = { proposalId: null, proposalSummary: "", changeCount: 0, asked: false, reasonFixesLeft: REASON_FIXES };
  const tools = createTools({ sandboxId: input.sandboxId, requestId: input.requestId, emit, state });
  const stopWhenDone = () => Boolean(state.proposalId) || state.asked;

  let usd = 0;
  let steps = 0;
  let tokens = 0;
  const toolCalls: string[] = [];
  const startedAt = Date.now();
  let stepStartedAt = startedAt;
  const system = systemPrompt(agencyToday());
  const transcript = new Transcript(system, input.text);
  const finish = (failed: boolean): RunAgentResult => ({
    proposalId: state.proposalId,
    asked: state.asked,
    failed,
    usd,
    steps,
    tokens,
    durationMs: Date.now() - startedAt,
    toolCalls,
  });
  try {
    const result = await generateText({
      model: input.model,
      system,
      prompt: input.text,
      tools,
      stopWhen: [stepCountIs(MAX_STEPS), stopWhenDone],
      timeout: TIMEOUT_MS,
      maxRetries: 1,
      abortSignal: input.abortSignal,
      onStepFinish: (step: any) => {
        steps += 1;
        // Counted step by step, so a run that fails or times out halfway still counts towards the daily cap.
        const stepUsd = estimateUsd(step.usage ?? {});
        const stepTokens = (step.usage?.inputTokens ?? 0) + (step.usage?.outputTokens ?? 0);
        usd += stepUsd;
        tokens += stepTokens;
        const text = String(step.text ?? "").trim();
        if (text) emit({ type: "status", text: text.slice(0, 500) });
        recorder?.llm({
          name: `step ${steps}`,
          input: transcript.asked(modelName()),
          output: describeAnswer(step) || undefined,
          model: modelName(),
          tokens: stepTokens,
          costUsd: stepUsd,
          durationMs: Date.now() - stepStartedAt,
        });
        transcript.add(step);
        for (const call of step.toolResults ?? []) {
          toolCalls.push(call.toolName);
          recorder?.tool(call.toolName, call.input, call.output);
        }
        stepStartedAt = Date.now();
      },
    } as any);
    if (state.proposalId) {
      emit({ type: "proposal", proposalId: state.proposalId, summary: state.proposalSummary, changes: state.changeCount });
    } else if (!state.asked && !String(result.text ?? "").trim()) {
      emit({ type: "error", message: FAILURE_MESSAGE });
      return finish(true);
    }
    return finish(false);
  } catch (err) {
    logger.warn("agent run failed", serializeError(err));
    emit({ type: "error", message: FAILURE_MESSAGE });
    // A proposal saved just before a later failure is still a complete, checked plan.
    if (state.proposalId) emit({ type: "proposal", proposalId: state.proposalId, summary: state.proposalSummary, changes: state.changeCount });
    return finish(!state.proposalId);
  } finally {
    recorder?.end();
  }
}
