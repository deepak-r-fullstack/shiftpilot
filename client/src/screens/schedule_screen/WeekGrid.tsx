import { useMemo, useState, DragEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DisplayButton, DisplayError, DisplayLoading } from "components/display_components";
import { useCaregivers, useSchedule } from "utils/hooks/useShiftPilotQueries";
import { addDays, agencyDate, firstName, formatTime, dateLabel, shortDateLabel, weekDates } from "utils/helper_functions/format";
import { getErrorMessage } from "utils/services/api_services/apiClient";
import { MoveVisitDialog, MoveTarget } from "./MoveVisitDialog";
import { Visit } from "utils/types";

// The week at a glance: one row per caregiver, one column per day (agency time).
// Open visits (nobody assigned yet) sit in their own row at the top, in amber.

const OPEN_ROW = "__open__";

interface ChipProps {
  visit: Visit;
  open: boolean;
  onPick: () => void;
  onDrag: (event: DragEvent<HTMLButtonElement>) => void;
  onEnd: () => void;
}

const VisitChip = ({ visit, open, onPick, onDrag, onEnd }: ChipProps) => (
  <button type="button" disabled={visit.status !== "scheduled"} draggable={visit.status === "scheduled"}
    onClick={onPick} onDragStart={onDrag} onDragEnd={onEnd}
    aria-label={`${visit.status === "scheduled" ? "Move" : "Completed"} visit for ${visit.clientName} at ${formatTime(visit.start)}`}
    className={`text-left enabled:cursor-grab enabled:hover:border-brand rounded-md border px-2 py-1 text-xs leading-tight ${
      open ? "border-waiting/40 bg-waiting-tint text-waiting" : visit.status === "completed" ? "border-line bg-paper text-ink-faint" : "border-brand/20 bg-brand-tint text-ink"
    }`}
    title={`${visit.code} · ${visit.clientName} · ${formatTime(visit.start)}–${formatTime(visit.end)} · ${visit.units} units · ${visit.caregiverName ?? "open"}`}
  >
    <span className="font-semibold">{formatTime(visit.start)}</span> {firstName(visit.clientName)} {visit.clientName.split(" ")[1]?.[0] ?? ""}.
  </button>
);

export const WeekGrid = ({ monday, onWeekChange, today }: { monday: string; onWeekChange: (monday: string) => void; today: string }) => {
  const days = useMemo(() => weekDates(monday), [monday]);
  const [dragged, setDragged] = useState<Visit | null>(null);
  const [hovered, setHovered] = useState("");
  const [target, setTarget] = useState<MoveTarget | null>(null);
  const endDrag = () => { setDragged(null); setHovered(""); };
  // A little wider than the week, then filtered by the agency's own dates (time zones never cut a visit off).
  const from = `${addDays(monday, -1)}T00:00:00.000Z`;
  const to = `${addDays(monday, 8)}T12:00:00.000Z`;
  const { data: visits, isLoading, error, refetch } = useSchedule(from, to);
  const roster = useCaregivers();
  const caregivers = roster.data;

  const { cells, hours, openCount } = useMemo(() => {
    const cells = new Map<string, Visit[]>();
    const hours = new Map<string, number>();
    let openCount = 0;
    for (const visit of visits ?? []) {
      const day = agencyDate(visit.start);
      if (visit.status === "cancelled" || !days.includes(day)) continue;
      const key = `${visit.caregiverCode ?? OPEN_ROW}|${day}`;
      const existing = cells.get(key);
      if (existing) existing.push(visit);
      else cells.set(key, [visit]);
      if (!visit.caregiverCode) openCount++;
      else {
        const duration = (Date.parse(visit.end) - Date.parse(visit.start)) / 3_600_000;
        hours.set(visit.caregiverCode, (hours.get(visit.caregiverCode) ?? 0) + duration);
      }
    }
    return { cells, hours, openCount };
  }, [visits, days]);

  const rows = [{ code: OPEN_ROW, name: "Open visits", maxHoursPerWeek: 0 }, ...(caregivers ?? [])];

  return (
    <section className="rounded-lg border border-line bg-sheet" aria-label="Week schedule">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="font-semibold">Week of {dateLabel(monday)}</h2>
          <p className="text-xs text-ink-faint">Times in Denver (agency) time · {openCount} open visit{openCount === 1 ? "" : "s"}</p>
        </div>
        <div className="flex gap-1">
          <DisplayButton variant="ghost" onClick={() => onWeekChange(addDays(monday, -7))} aria-label="Previous week" icon={<ChevronLeft className="h-4 w-4" />} />
          <DisplayButton variant="secondary" onClick={() => onWeekChange(addDays(today, 0))}>This week</DisplayButton>
          <DisplayButton variant="ghost" onClick={() => onWeekChange(addDays(monday, 7))} aria-label="Next week" icon={<ChevronRight className="h-4 w-4" />} />
        </div>
      </div>

      <p className="border-b border-line px-4 py-2 text-xs text-ink-soft">Drag a scheduled visit to another caregiver or day, or select it to choose where it goes.</p>
      {target && <MoveVisitDialog target={target} caregivers={caregivers ?? []} onClose={() => setTarget(null)} />}
      {isLoading || roster.isLoading ? (
        <div className="px-4">
          <DisplayLoading label="Loading the week" />
        </div>
      ) : error || roster.error ? (
        <div className="p-4">
          <DisplayError message={getErrorMessage(error ?? roster.error)} onRetry={() => { void refetch(); void roster.refetch(); }} />
        </div>
      ) : (
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-sheet">
              <tr>
                <th className="w-44 border-b border-line px-3 py-2 text-left text-xs font-semibold text-ink-soft">Caregiver</th>
                {days.map((day) => (
                  <th key={day} className={`border-b border-line px-2 py-2 text-left text-xs font-semibold ${day === today ? "text-brand" : "text-ink-soft"}`}>
                    {shortDateLabel(day)}
                    {day === today && <span className="ml-1 font-normal">(today)</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const open = row.code === OPEN_ROW;

                return (
                  <tr key={row.code} className={open ? "bg-waiting-tint/40" : "even:bg-paper/50"}>
                    <th scope="row" className="border-b border-line px-3 py-2 text-left align-top font-normal">
                      <span className={`block font-medium ${open ? "text-waiting" : ""}`}>{row.name}</span>
                      {!open && (
                        <span className="text-xs text-ink-faint">
                          {Math.round((hours.get(row.code) ?? 0) * 10) / 10} of {row.maxHoursPerWeek} h
                        </span>
                      )}
                    </th>
                    {days.map((day) => (
                      <td key={day} data-day={day} data-caregiver={row.code}
                        onDragOver={(event) => {
                          if (!dragged || (day === agencyDate(dragged.start) && row.code === (dragged.caregiverCode ?? OPEN_ROW))) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setHovered(`${row.code}|${day}`);
                        }}
                        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(""); }}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (dragged && (day !== agencyDate(dragged.start) || row.code !== (dragged.caregiverCode ?? OPEN_ROW))) {
                            setTarget({ visit: dragged, date: day, caregiver: open ? "" : row.code });
                          }
                          endDrag();
                        }}
                        className={`border-b border-line px-1.5 py-1.5 align-top ${hovered === `${row.code}|${day}` ? "bg-brand-tint ring-2 ring-inset ring-brand" : ""}`}>
                        <div className="flex flex-col gap-1">
                          {(cells.get(`${row.code}|${day}`) ?? []).map((visit) => (
                            <VisitChip key={visit.code} visit={visit} open={open}
                              onPick={() => setTarget({ visit, date: day, caregiver: visit.caregiverCode ?? "" })}
                              onDrag={(event) => {
                                event.dataTransfer.setData("text/plain", visit.code);
                                event.dataTransfer.effectAllowed = "move";
                                setDragged(visit);
                              }}
                              onEnd={endDrag} />
                          ))}
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
