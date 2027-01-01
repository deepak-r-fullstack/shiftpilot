// The conversation so far, in the plain { system, messages } shape AgentReplay understands.
// Recorded with every AI step, so a run can be replayed AND forked: change what a tool returned,
// ask the AI again, and see what it would have done.

const MAX_RESULT_CHARS = 2000; // a tool result; the whole step is cut at 32 KB by AgentReplay

interface TranscriptMessage {
  role: "user" | "assistant";
  content: string;
}

const short = (value: unknown) => {
  const text = typeof value === "string" ? value : JSON.stringify(value) ?? "";
  return text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}… (cut)` : text;
};

interface StepLike {
  text?: string;
  toolCalls?: { toolName: string; input: unknown }[];
  toolResults?: { toolName: string; output: unknown }[];
}

/** What the AI answered in one step: its words, and the tools it chose. */
export function describeAnswer(step: StepLike): string {
  const calls = (step.toolCalls ?? []).map((call) => `Use ${call.toolName} with ${short(call.input)}`);
  return [String(step.text ?? "").trim(), ...calls].filter(Boolean).join("\n");
}

export class Transcript {
  private readonly messages: TranscriptMessage[];

  constructor(private readonly system: string, request: string) {
    this.messages = [{ role: "user", content: request }];
  }

  /** What the AI was asked in the step that is about to be recorded. */
  asked(model: string) {
    return { model, system: this.system, messages: [...this.messages] };
  }

  /** Adds a finished step, so the next one shows it. */
  add(step: StepLike) {
    const answer = describeAnswer(step);
    if (answer) this.messages.push({ role: "assistant", content: answer });
    const results = (step.toolResults ?? []).map((result) => `${result.toolName} returned ${short(result.output)}`);
    if (results.length > 0) this.messages.push({ role: "user", content: results.join("\n") });
  }
}
