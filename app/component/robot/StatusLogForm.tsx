"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Button, Input, Modal, Toggle } from "../ui";
import { ROOM_SECTIONS } from "../room/floorPlan";
import type { RobotStatusLogEntry } from "@/app/lib/robotStatus";
import { newLogId, randomTimes, readPresentationLogs, writePresentationLogs, writePresentationMix, writePresentationRuns } from "@/app/lib/presentationLogs";

/** Total logs: the default, and the most the form allows. */
const DEFAULT_TOTAL = 10_000;
const MAX_TOTAL = 20_000;
/** Default start and end time (HH:MM). */
const DEFAULT_START = "08:00";
const DEFAULT_END = "17:00";

const DAY_MS = 86_400_000;
/** "HH:MM" on the day that starts at `dayMs` (local midnight), in ms; NaN when the time is empty or invalid. */
const atTime = (dayMs: number, time: string) => {
  const [h, m] = time.split(":").map(Number);
  if (!time || ![h, m].every(Number.isFinite)) return NaN;
  const d = new Date(dayMs);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
const FAIL_DETAILS = ["Sensor alignment out of range", "Pick arm timeout", "Vacuum pressure low", "Gear cluster jam", "Photo tray position error"];

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export interface StatusLogFormProps {
  onClose: () => void;
  /**
   * Every machine in the room, in floor-plan order. `id` is its robot's robotID, or the machine id when
   * it has no robot record (`showOnly`: a stand-in that exists on /show only). Powered-on robots start
   * on; only robots that are on get logs.
   */
  robots: { machineId: string; id: string; name: string; on: boolean; showOnly: boolean }[];
}

/**
 * Generates mock inspection results for the /show presentation page: a number of logs at random times between a
 * start and an end time (HH:MM, today), the chosen share of them PASS (the rest FAIL), each given to a randomly
 * picked ticked robot. /show only shows a log once its time has come, so logs timed in the future appear
 * one by one during the presentation. They are kept in this browser only (see presentationLogs) and never
 * sent to the database.
 */
export function StatusLogForm({ robots, onClose }: StatusLogFormProps) {
  const formId = useId();
  // A start and an end time today (HH:MM; an end at or before the start means the next morning).
  const [day] = useState(() => new Date().setHours(0, 0, 0, 0));
  const [startTime, setStartTime] = useState(DEFAULT_START);
  const [endTime, setEndTime] = useState(DEFAULT_END);
  const [total, setTotal] = useState(String(DEFAULT_TOTAL));
  const [passPercent, setPassPercent] = useState("98");
  const router = useRouter();
  // On by default: the modal always opens with mixing on, and saves it so /show matches. Saved the moment
  // it changes too, since it applies to the whole /show log, not to one run.
  const [mix, setMix] = useState(true);
  useEffect(() => {
    writePresentationMix(true);
  }, []);
  const changeMix = (on: boolean) => {
    setMix(on);
    writePresentationMix(on);
  };
  // Ticks the user changed; untouched robots start ticked (on), so Generate works even when every robot is powered off.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const chosenIds = robots.filter((r) => ticked[r.machineId] ?? true).map((r) => r.id);
  // One flat list sorted by room section name (A–Z); robots of the same section keep floor-plan order, and
  // machines in no section go last.
  const sortedRobots = useMemo(() => {
    const sectionOf = new Map(ROOM_SECTIONS.flatMap((s) => s.machineIds.map((id) => [id, s.label] as const)));
    return robots
      .map((r, i) => ({ r, i, section: sectionOf.get(r.machineId) }))
      .sort((a, b) => (a.section === undefined ? 1 : 0) - (b.section === undefined ? 1 : 0) || (a.section ?? "").localeCompare(b.section ?? "") || a.i - b.i)
      .map(({ r, section }) => ({ ...r, section }));
  }, [robots]);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // Generate opens /show right away; prefetch it so the jump is instant.
  useEffect(() => router.prefetch("/show"), [router]);

  // Both times are today; an end at or before the start is the next day
  const rangeStart = atTime(day, startTime);
  const typedEnd = atTime(day, endTime);
  const rangeEnd = typedEnd <= rangeStart ? typedEnd + DAY_MS : typedEnd;
  const startOk = Number.isFinite(rangeStart);
  const endOk = Number.isFinite(rangeEnd) && rangeEnd > rangeStart;
  const endsNextDay = startOk && endOk && new Date(rangeEnd).getDate() !== new Date(rangeStart).getDate();
  const totalN = Number(total);
  const countOk = startOk && endOk && Number.isInteger(totalN) && totalN >= 1 && totalN <= MAX_TOTAL;
  const pct = Number(passPercent);
  const pctOk = Number.isFinite(pct) && pct >= 0 && pct <= 100;
  // Round the fails up, so any pass rate under 100% gives at least one FAIL for the show
  const passesFor = (total: number) => total - Math.ceil((total * (100 - pct)) / 100 - 1e-9);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosenIds.length) return setMessage({ tone: "error", text: "Switch on at least one robot." });
    if (!countOk || !pctOk) return setMessage({ tone: "error", text: `Check the start and end times, a total of 1–${MAX_TOTAL} logs and a pass rate of 0–100%.` });

    // Random times (each hour with its own load) between the start and the end, each log on a random ticked robot
    const picks = randomTimes(rangeStart, rangeEnd, totalN).map((at) => ({ robot_id: pick(chosenIds), at }));

    // Exactly `passes` PASS results, shuffled so the fails land at random places.
    const passes = passesFor(picks.length);
    const statuses = Array.from({ length: picks.length }, (_, i): RobotStatusLogEntry["status"] => (i < passes ? "PASS" : "FAIL")).sort(() => Math.random() - 0.5);
    const generated: RobotStatusLogEntry[] = picks.map((pick_, i) => ({
      id: newLogId(),
      robot_id: pick_.robot_id,
      status: statuses[i],
      failDetail: statuses[i] === "FAIL" ? pick(FAIL_DETAILS) : "",
      datetime: new Date(pick_.at).toISOString(),
    }));
    // Each run replaces the previous one (logs and the robots it switched on), so runs never pile up on /show.
    writePresentationLogs(generated.sort((a, b) => b.datetime.localeCompare(a.datetime)));
    // Every robot switched on turns ON at the start time (not only the ones that happened to get a log)
    writePresentationRuns([{ start: rangeStart, robotIds: chosenIds }]);
    router.push("/show");
  };

  // Clear asks first, in an app modal (not the browser's confirm box)
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearTotal, setClearTotal] = useState(0);
  const clear = () => {
    const total = readPresentationLogs()?.length ?? 0;
    if (!total) return setMessage({ tone: "ok", text: "The presentation log is already empty." });
    setClearTotal(total);
    setConfirmClear(true);
  };
  const doClear = () => {
    writePresentationLogs([]);
    writePresentationRuns([]);
    setConfirmClear(false);
    setMessage({ tone: "ok", text: `Cleared ${clearTotal} presentation logs.` });
  };

  return (
    <>
    <Modal
      open
      onClose={onClose}
      width="w-[84rem]"
      height="max-h-[92dvh]"
      title="Generate presentation logs"
      description="Mock results for the /show page only. Nothing is saved to the database."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm text-muted">
            {countOk && pctOk
              ? `${totalN} logs at random times from ${startTime} to ${endTime}${endsNextDay ? " (next day)" : ""}, about ${pct}% PASS, on ${chosenIds.length} robot${chosenIds.length === 1 ? "" : "s"}`
              : `Set a start and end time, a total of 1–${MAX_TOTAL} logs and a pass rate of 0–100%.`}
          </p>
          {message && (
            <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-brand"}>
              {message.text}
            </p>
          )}
          </div>
        <div className="flex shrink-0 gap-2">
          <Button type="submit" form={formId} disabled={!chosenIds.length}>Generate logs</Button>
          <Button type="button" variant="secondary" onClick={clear}>Clear logs</Button>
        </div>
        </div>
      }
    >
    {/* Laid out to fit one screen with no scrolling: every setting in one row, the run options beside the
        robot count, and the robots in a compact grid. Narrow screens still stack and scroll inside the modal. */}
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Input autoFocus type="time" step={3600} label="Start time (today)" className="[color-scheme:light] dark:[color-scheme:dark]" value={startTime} onChange={(e) => setStartTime(e.target.value)} error={!startOk ? "Pick a start time" : undefined} />
        <Input
          type="time"
          step={3600}
          label="End time"
          className="[color-scheme:light] dark:[color-scheme:dark]"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          hint={endsNextDay ? "Next day" : undefined}
          error={!endOk ? "Pick an end time" : undefined}
        />
        <Input label="Total logs" type="number" min={1} max={MAX_TOTAL} step={1} value={total} onChange={(e) => setTotal(e.target.value)} error={total && !(Number.isInteger(totalN) && totalN >= 1 && totalN <= MAX_TOTAL) ? `1 to ${MAX_TOTAL}` : undefined} />
        <Input label="Pass rate (%)" type="number" min={0} max={100} value={passPercent} onChange={(e) => setPassPercent(e.target.value)} error={passPercent && !pctOk ? "0–100" : undefined} />
      </div>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="sr-only">Robots</legend>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-sm font-medium">Robots <span className="font-normal text-muted">({chosenIds.length}/{robots.length} on)</span></span>
          <Toggle size="sm" className="!w-auto" label="Mix with real logs" title="On: /show lists the live database logs together with the mock ones" checked={mix} onChange={changeMix} />
          {/* Every robot at once: ON when all are on; a partly-on room shows OFF and turns all on when flipped */}
          <Toggle
            size="sm"
            className="!w-auto"
            label="All robots"
            title="Switch every robot in the room"
            checked={chosenIds.length === robots.length}
            onChange={(on) => setTicked(Object.fromEntries(robots.map((r) => [r.machineId, on])))}
          />
        </div>
        {/* Every robot in one grid, sorted by section name; each has its own ON / OFF */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {sortedRobots.map((r) => (
            <Toggle
              key={r.machineId}
              label={r.name || r.machineId}
              size="sm"
              title={`${r.section ? `${r.section} · ` : ""}${r.showOnly ? `${r.machineId}: no robot record, for show only` : `Robot ${r.id} on ${r.machineId}${r.on ? "" : " (power off)"}`}`}
              checked={ticked[r.machineId] ?? true}
              onChange={(on) => setTicked((t) => ({ ...t, [r.machineId]: on }))}
            />
          ))}
        </div>
      </fieldset>
    </form>
    </Modal>
    <Modal
      open={confirmClear}
      onClose={() => setConfirmClear(false)}
      title="Clear presentation logs?"
      description="The live log is not affected."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmClear(false)}>Keep logs</Button>
          <Button variant="danger" onClick={doClear}>Delete {clearTotal} logs</Button>
        </div>
      }
    >
      <p className="text-sm">All {clearTotal} mock logs, and the robots they switched on, are removed from the show page.</p>
    </Modal>
    </>
  );
}
