import { ExternalLink, RotateCcw, Send } from "lucide-react";
import { DisplayBadge, DisplayButton, Tone } from "components/display_components";
import { GuardInfo, Proposal, ProposalStatus } from "utils/types";

// The bottom of the review: send the approved changes, then follow what AgentGuard decided.

const STATUS: Record<ProposalStatus, { label: string; tone: Tone }> = {
  draft: { label: "Not applied yet", tone: "neutral" },
  applying: { label: "Sending to AgentGuard", tone: "waiting" },
  applied: { label: "Applied", tone: "done" },
  pending_approval: { label: "Waiting for a manager in AgentGuard", tone: "waiting" },
  denied: { label: "Refused by a rule", tone: "refused" },
  undone: { label: "Undone", tone: "undone" },
  failed: { label: "Failed", tone: "refused" },
};

interface ApplyBarProps {
  proposal: Proposal;
  guard: GuardInfo | undefined;
  approvedCount: number;
  pendingCount: number;
  applying: boolean;
  onApply: () => void;
  undoing: boolean;
  onUndo: () => void;
}

export const ApplyBar = ({ proposal, guard, approvedCount, pendingCount, applying, onApply, undoing, onUndo }: ApplyBarProps) => {
  const status = STATUS[proposal.status];
  const undoHere = Boolean(guard?.canUndoHere);
  // When Undo is offered here, the AgentGuard link is only for reading the record.
  const guardUrl = guard?.guardUrl;
  const linkLabel =
    proposal.status === "applied" && !undoHere ? "Undo in AgentGuard" : proposal.status === "pending_approval" ? "Open in AgentGuard" : "See it in AgentGuard";

  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-line bg-sheet/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <DisplayBadge tone={status.tone}>{status.label}</DisplayBadge>
          {proposal.status === "draft" ? (
            <span className="text-ink-soft">
              {approvedCount} approved{pendingCount > 0 ? `, ${pendingCount} still waiting for you` : ""}
            </span>
          ) : (
            proposal.guardMessage && <span className="text-ink-soft">{proposal.guardMessage}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {guardUrl && (
            // A real link styled as a button: a <button> inside an <a> is invalid HTML and confuses keyboards and screen readers.
            <a
              href={guardUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-md border border-line bg-sheet px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:border-ink-faint"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              {linkLabel}
            </a>
          )}
          {undoHere && (
            <DisplayButton variant="secondary" loading={undoing} onClick={onUndo} icon={<RotateCcw className="h-4 w-4" />}>
              Undo this plan
            </DisplayButton>
          )}
          {proposal.status === "draft" && (
            <DisplayButton variant="primary" size="lg" disabled={approvedCount === 0} loading={applying} onClick={onApply} icon={<Send className="h-4 w-4" />}>
              Apply {approvedCount} approved change{approvedCount === 1 ? "" : "s"}
            </DisplayButton>
          )}
        </div>
      </div>
    </div>
  );
};
