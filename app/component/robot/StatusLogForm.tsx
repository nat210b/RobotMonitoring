"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Button, Input, Modal, Select, Toggle } from "../ui";
import { ROOM_SECTIONS } from "../room/floorPlan";
import type { RobotStatusLogEntry } from "@/app/lib/robotStatus";
import { newLogId, readPresentationLogs,writePresentationLogs, writePresentationMix, writePresentationRuns } from "@/app/lib/presentationLogs";

const MAX_COUNT = 2000;
/** Ceiling for "Max logs / step": a step never brings in more than this many logs. */
const MAX_PER_STEP = 10;
const MIN_DELAY_S = 10;

const DAY_MS = 86_400_000;
/** Time of day as the value of a time input (local time, to the second). */
const toTimeInput = (d: Date) => {
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
/** "HH:MM" or "HH:MM:SS" on the day that starts at `dayMs` (local midnight), in ms; NaN when the time is empty or invalid. */
const atTime = (dayMs: number, time: string) => {
  const [h, m, s = 0] = time.split(":").map(Number);
  if (!time || ![h, m, s].every(Number.isFinite)) return NaN;
  const d = new Date(dayMs);
  d.setHours(h, m, s, 0);
  return d.getTime();
};
const TIME_MODE_OPTIONS = [
  { value: "duration", label: "Duration" },
  { value: "range", label: "Start – end time" },
];
/** Run length choices for duration mode, in minutes. */
const DURATION_OPTIONS = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720].map((m) => ({ value: String(m), label: m < 60 ? `${m} min` : `${m / 60} h` }));
const formatDuration = (ms: number) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return [h && `${h} h`, m && `${m} min`, sec && `${sec} s`].filter(Boolean).join(" ") || "0 s";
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
 * Generates mock inspection results for the /show presentation page: one log every `delay` seconds from
 * the start time to the end time, the chosen share of them PASS (the rest FAIL), each given to a randomly
 * picked ticked robot. /show only shows a log once its time has come, so logs timed in the future appear
 * one by one during the presentation. They are kept in this browser only (see presentationLogs) and never
 * sent to the database.
 */
export function StatusLogForm({ robots, onClose }: StatusLogFormProps) {
  const formId = useId();
  // The run length is set one of two ways, never both and never with a date:
  //  - "duration": starts the moment Generate is pressed and runs for the picked number of minutes;
  //  - "range": a start and an end time today (an end at or before the start means the next morning).
  const [timeMode, setTimeMode] = useState<"duration" | "range">("duration");
  const [day] = useState(() => new Date().setHours(0, 0, 0, 0));
  const [duration, setDuration] = useState("30"); // minutes
  const [startTime, setStartTime] = useState(() => toTimeInput(new Date()));
  const [endTime, setEndTime] = useState(() => toTimeInput(new Date(Date.now() + 30 * 60_000)));
  const [delay, setDelay] = useState("30");
  // Logs that arrive together at each step: a random number between these two (the max starts at the robot count)
  const [minPer, setMinPer] = useState("1");
  // Starts at the ceiling (fewer if the room has fewer robots)
  const [maxPer, setMaxPer] = useState(() => String(Math.min(MAX_PER_STEP, robots.length)));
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
  // Ticks the user changed; untouched robots follow their power state.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const chosenIds = robots.filter((r) => ticked[r.machineId] ?? r.on).map((r) => r.id);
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

  // Start / end time mode: both today; an end at or before the start is the next day
  const rangeStart = atTime(day, startTime);
  const typedEnd = atTime(day, endTime);
  const rangeEnd = typedEnd <= rangeStart ? typedEnd + DAY_MS : typedEnd;
  const startOk = timeMode === "duration" || Number.isFinite(rangeStart);
  const endOk = timeMode === "duration" || (Number.isFinite(rangeEnd) && rangeEnd > rangeStart);
  const endsNextDay = timeMode === "range" && startOk && endOk && new Date(rangeEnd).getDate() !== new Date(rangeStart).getDate();
  // Length of the run; the start itself is fixed when Generate is pressed (now, in duration mode)
  const lengthMs = timeMode === "duration" ? Number(duration) * 60_000 : rangeEnd - rangeStart;
  const delayMs = Number(delay) * 1000;
  const delayOk = Number.isFinite(delayMs) && delayMs >= MIN_DELAY_S * 1000;
  // One step every `delay` seconds from start to end; each step brings in minPer..maxPer logs at random
  const steps = startOk && endOk && delayOk ? Math.floor(lengthMs / delayMs) + 1 : 0;
  const lo = Number(minPer);
  const hi = Number(maxPer);
  const maxPerOk = Number.isInteger(hi) && hi >= 1 && hi <= MAX_PER_STEP;
  const perOk = maxPerOk && Number.isInteger(lo) && lo >= 1 && lo <= hi;
  // A step can't hold more logs than there are robots switched on (each robot at most once per step)
  const effLo = Math.min(lo, chosenIds.length);
  const effHi = Math.min(hi, chosenIds.length);
  const minTotal = steps * effLo;
  const maxTotal = steps * effHi;
  const countOk = steps >= 1 && perOk && minTotal <= MAX_COUNT;
  const pct = Number(passPercent);
  const pctOk = Number.isFinite(pct) && pct >= 0 && pct <= 100;
  // Round the fails up, so any pass rate under 100% gives at least one FAIL for the show
  const passesFor = (total: number) => total - Math.ceil((total * (100 - pct)) / 100 - 1e-9);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosenIds.length) return setMessage({ tone: "error", text: "Switch on at least one robot." });
    if (!countOk || !pctOk) return setMessage({ tone: "error", text: `Check the times (delay at least ${MIN_DELAY_S} s), the logs per step (min ≤ max ≤ ${MAX_PER_STEP}) and a pass rate of 0–100%.` });

    // Duration mode starts now; start / end mode uses the picked start time today
    const startMs = timeMode === "duration" ? Date.now() : rangeStart;
    const endMs = startMs + lengthMs;

    // Each step: a random number of logs, each for a different robot, spread evenly across the step
    const picks: { robot_id: string; at: number }[] = [];
    for (let step = 0; step < steps; step++) {
      const k = effLo + Math.floor(Math.random() * (effHi - effLo + 1));
      const robotsNow = [...chosenIds].sort(() => Math.random() - 0.5).slice(0, k);
      robotsNow.forEach((robot_id, j) => picks.push({ robot_id, at: Math.min(startMs + step * delayMs + (j * delayMs) / k, endMs) }));
    }
    if (picks.length > MAX_COUNT) return setMessage({ tone: "error", text: `That would make ${picks.length} logs (max ${MAX_COUNT}). Lower the maximum per step or shorten the time range.` });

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
    writePresentationRuns([{ start: startMs, robotIds: chosenIds }]);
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
              ? `${steps} steps over ${formatDuration((steps - 1) * delayMs)}, ${effLo === effHi ? effLo : `${effLo}–${effHi}`} logs each: ${minTotal === maxTotal ? minTotal : `${minTotal}–${maxTotal}`} in total, about ${pct}% PASS, on ${chosenIds.length} robot${chosenIds.length === 1 ? "" : "s"}`
              : minTotal > MAX_COUNT
                ? `At least ${minTotal} logs is too many (max ${MAX_COUNT}): use a longer delay, a shorter time range or a lower minimum.`
                : "Set a duration or a start and end time, a delay, logs per step and a pass rate."}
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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {/* Pick one way to set the run: a duration from now, or a start and end time today (no date either way) */}
        <Select autoFocus label="Set time by" options={TIME_MODE_OPTIONS} value={timeMode} onChange={(e) => setTimeMode(e.target.value as "duration" | "range")} />
        {timeMode === "duration" ? (
          <Select label="Duration (from now)" options={DURATION_OPTIONS} value={duration} onChange={(e) => setDuration(e.target.value)} />
        ) : (
          <>
            <Input type="time" step={1} label="Start time (today)" className="[color-scheme:light] dark:[color-scheme:dark]" value={startTime} onChange={(e) => setStartTime(e.target.value)} error={!startOk ? "Pick a start time" : undefined} />
            <Input
              type="time"
              step={1}
              label="End time"
              className="[color-scheme:light] dark:[color-scheme:dark]"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              hint={endsNextDay ? "Next day" : undefined}
              error={!endOk ? "Pick an end time" : undefined}
            />
          </>
        )}
        <Input label="Delay (s)" type="number" min={MIN_DELAY_S} step={1} value={delay} onChange={(e) => setDelay(e.target.value)} error={!delayOk ? `At least ${MIN_DELAY_S} s` : undefined} />
        <Input label="Pass rate (%)" type="number" min={0} max={100} value={passPercent} onChange={(e) => setPassPercent(e.target.value)} error={passPercent && !pctOk ? "0–100" : undefined} />
        <Input label="Min logs / step" type="number" min={1} step={1} value={minPer} onChange={(e) => setMinPer(e.target.value)} error={!perOk ? "1 to max" : undefined} />
        <Input label={`Max logs / step (max ${MAX_PER_STEP})`} type="number" min={1} max={MAX_PER_STEP} step={1} value={maxPer} onChange={(e) => setMaxPer(e.target.value)} error={!maxPerOk ? `1 to ${MAX_PER_STEP}` : undefined} />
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
              checked={ticked[r.machineId] ?? r.on}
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
