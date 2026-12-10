import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { DisplayButton } from "components/display_components";
import { agencyDate, formatLongDay, formatTimeRange } from "utils/helper_functions/format";
import { queryKeys } from "utils/hooks/useShiftPilotQueries";
import { getErrorMessage } from "utils/services/api_services/apiClient";
import { proposalService } from "utils/services/api_services/shiftpilot_service";
import { Caregiver, Visit } from "utils/types";

export interface MoveTarget {
  visit: Visit;
  date: string;
  caregiver: string;
}

export const MoveVisitDialog = ({ target, caregivers, onClose }: { target: MoveTarget; caregivers: Caregiver[]; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState(target.date);
  const [caregiver, setCaregiver] = useState(target.caregiver);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { visit } = target;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const move = useMutation({
    mutationFn: () => proposalService.scheduleMove({ visitCode: visit.code, expectedVersion: visit.version, date, caregiverCode: caregiver || null }),
    onSuccess: ({ data }) => {
      cache.setQueryData(queryKeys.proposal(data._id), data);
      navigate(`/proposals/${data._id}`);
    },
    onError: () => cache.invalidateQueries({ queryKey: ["schedule"] }),
  });
  const unchanged = date === agencyDate(visit.start) && caregiver === (visit.caregiverCode ?? "");
  return (
    <dialog ref={dialog} aria-labelledby="move-title" onCancel={(event) => { event.preventDefault(); if (!move.isPending) onClose(); }}
      className="w-[min(26rem,94vw)] rounded-lg border border-line bg-sheet p-5 text-ink shadow-xl backdrop:bg-black/40">
      <h2 id="move-title" className="text-lg font-semibold">Move {visit.clientName}’s visit</h2>
      <p className="mt-1 text-sm text-ink-soft">{formatLongDay(visit.start)} · {visit.caregiverName ?? "Open visit"}</p>
      <p className="mb-4 text-sm">{formatTimeRange(visit.start, visit.end)} Denver time</p>
      <form onSubmit={(event) => { event.preventDefault(); if (!unchanged && !move.isPending) move.mutate(); }}>
        <fieldset disabled={move.isPending} className="grid gap-3">
          <label className="grid gap-1 text-sm font-medium">New day
            <input type="date" required value={date} className="rounded-md border border-line p-2" onChange={(e) => { setDate(e.target.value); move.reset(); }} />
          </label>
          <div className="grid gap-1 text-sm font-medium">
            <label htmlFor="move-caregiver">Caregiver</label>
            <select id="move-caregiver" value={caregiver} className="rounded-md border border-line p-2" onChange={(e) => { setCaregiver(e.target.value); move.reset(); }}>
              <option value="">Open visit (unassigned)</option>
              {caregivers.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
        </fieldset>
        <p className="my-3 text-sm text-ink-soft">The hours stay the same. Review and approve the change before it reaches the schedule.</p>
        {move.error && <p role="alert" className="mb-3 text-sm text-refused">{getErrorMessage(move.error)}</p>}
        <div className="flex justify-end gap-2">
          <DisplayButton onClick={onClose} disabled={move.isPending}>Cancel</DisplayButton>
          <DisplayButton variant="primary" type="submit" loading={move.isPending} disabled={!date || unchanged}>Review move</DisplayButton>
        </div>
      </form>
    </dialog>
  );
};
