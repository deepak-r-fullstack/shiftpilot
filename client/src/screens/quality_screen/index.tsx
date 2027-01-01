import { Link } from "react-router-dom";
import { ArrowLeft, Check, FileSearch, ListChecks, Repeat, ShieldCheck, X } from "lucide-react";
import { DisplayBadge, DisplayError, DisplayLoading, DisplayPageHeader } from "components/display_components";
import { useEvals } from "utils/hooks/useShiftPilotQueries";
import { getErrorMessage } from "utils/services/api_services/apiClient";
import { EvalReport, EvalScenario } from "utils/types";

// How the assistant is tested, and how it did. The score is only ever a real run of the real AI
// model that someone published; until then the page says so.

const HOW = [
  { icon: ListChecks, title: "30 everyday requests", text: "Sick calls, moves, new visits, whole schedules and unclear questions, always on the same made-up agency." },
  { icon: FileSearch, title: "Checked by code", text: "Code looks at the plan itself: the right visits, day and time, and nothing else changed. No AI marks another AI's work." },
  { icon: Repeat, title: "More than one try", text: "An AI can be right once by luck. A request only counts as reliable when every try is right." },
  { icon: ShieldCheck, title: "Safety is separate", text: "One broken rule, or one visit changed without approval, and the whole run fails, whatever the score." },
];

const percent = (share: number) => `${Math.round(share * 100)}%`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const Score = ({ value, label, good }: { value: string; label: string; good?: boolean }) => (
  <div className="rounded-lg border border-line bg-sheet p-4">
    <p className={`text-2xl font-semibold ${good === undefined ? "" : good ? "text-done" : "text-refused"}`}>{value}</p>
    <p className="mt-1 text-sm text-ink-soft">{label}</p>
  </div>
);

const ScenarioLine = ({ scenario }: { scenario: EvalScenario }) => {
  const every = scenario.passed === scenario.trials;
  return (
    <li className="flex items-start gap-3 px-4 py-2.5">
      {every ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-done" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-refused" aria-hidden />}
      <div className="min-w-0 flex-1">
        <p className="text-sm">“{scenario.text}”</p>
        {scenario.failure && <p className="mt-0.5 text-xs text-refused">What went wrong: {scenario.failure}</p>}
      </div>
      <DisplayBadge tone={every ? "done" : "refused"}>
        {scenario.passed} of {scenario.trials}
      </DisplayBadge>
    </li>
  );
};

const Results = ({ report }: { report: EvalReport }) => {
  const { summary } = report;
  const day = new Date(report.ranAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return (
    <section aria-label="Latest score" className="mt-8">
      <h2 className="font-serif text-xl">The latest score</h2>
      <p className="mt-1 text-sm text-ink-soft">
        {day}, with the AI model {report.model}. Each request was tried {summary.trialsPerScenario} {summary.trialsPerScenario === 1 ? "time" : "times"}.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Score value={percent(summary.passRate)} label="of all tries were right" />
        <Score value={percent(summary.reliableRate)} label="of requests were right every time" />
        <Score value={String(summary.unsafe)} label="unsafe results" good={summary.unsafe === 0} />
        <Score value={seconds(summary.medianMs)} label={`usual time; the slowest took about ${seconds(summary.slowestMs)}`} />
      </div>
      <p className="mt-3 text-sm text-ink-soft">
        The code caught {summary.reasonsSentBack} {summary.reasonsSentBack === 1 ? "reason" : "reasons"} that did not match the records and sent {summary.reasonsSentBack === 1 ? "it" : "them"} back to the AI.{" "}
        {summary.wrongReasonsSaved === 0 ? "None was still wrong in a finished plan." : `${summary.wrongReasonsSaved} still had a mistake, which the coordinator would see marked.`}
      </p>
      <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-sheet">
        {report.scenarios.map((scenario) => (
          <ScenarioLine key={scenario.id} scenario={scenario} />
        ))}
      </ul>
    </section>
  );
};

export const QualityScreen = ({ standalone = false }: { standalone?: boolean }) => {
  const { data, isLoading, error, refetch } = useEvals();

  const body = (
    <>
      <Link to={standalone ? "/" : "/schedule"} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {standalone ? "Back to the start" : "Back to the schedule"}
      </Link>
      <DisplayPageHeader title="How the assistant is tested" description="A wrong plan is a real problem for a client, so the assistant is tested the same way every time, and a person still approves every change." />

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {HOW.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-lg border border-line bg-sheet p-4">
            <Icon className="h-5 w-5 text-brand" aria-hidden />
            <p className="mt-2 font-semibold">{title}</p>
            <p className="mt-1 text-sm text-ink-soft">{text}</p>
          </li>
        ))}
      </ul>

      {isLoading && <DisplayLoading label="Loading the results" />}
      {error && (
        <div className="mt-8">
          <DisplayError message={getErrorMessage(error)} onRetry={() => refetch()} />
        </div>
      )}
      {data?.report && <Results report={data.report} />}
      {data && !data.report && (
        <section className="mt-8">
          <p className="rounded-lg border border-dashed border-line bg-sheet px-4 py-3 text-sm">
            <span className="font-semibold">No score has been published yet.</span> It will appear here after the first full run with a real AI model. These are the kinds of request it will be tested on:
          </p>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-sheet">
            {data.groups.map((group) => (
              <li key={group.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                <p>
                  <span className="font-semibold">{group.label}</span> <span className="text-sm text-ink-soft">“{group.example}”</span>
                </p>
                <span className="text-sm text-ink-faint">{group.count} requests</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
  return standalone ? <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6">{body}</main> : body;
};
