import { logUnits, workDay, type RobotStatusLogEntry } from "./robotStatus";

/**
 * Mock status log shown on the /show presentation page. It lives in this browser's localStorage only:
 * nothing is written to the database. The main route's "Generate logs" form writes it, /show reads it.
 */
export const PRESENTATION_LOGS_KEY = "robot-presentation-logs-v2";

/**
 * Random id for a mock log. crypto.randomUUID only exists in secure contexts (HTTPS or localhost), so on the
 * LAN deployment (plain http://<ip>) it is missing; crypto.getRandomValues works everywhere, so fall back to it.
 */
export function newLogId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function readPresentationLogs(): RobotStatusLogEntry[] | null {
  try {
    const saved = localStorage.getItem(PRESENTATION_LOGS_KEY);
    return saved ? (JSON.parse(saved) as RobotStatusLogEntry[]) : null;
  } catch {
    return null;
  }
}

export function writePresentationLogs(logs: RobotStatusLogEntry[]) {
  try {
    localStorage.setItem(PRESENTATION_LOGS_KEY, JSON.stringify(logs));
  } catch {
    /* storage blocked or full: the presentation just won't see the change */
  }
}

/**
 * A "Generate logs" run: the robots switched on in the form and the time the run starts. On /show every
 * robot of a run is shown as ON from its start time on, so the room lights up as the logs begin.
 */
export type PresentationRun = { start: number; robotIds: string[] };
export const PRESENTATION_RUNS_KEY = "robot-presentation-runs-v1";

export function readPresentationRuns(): PresentationRun[] {
  try {
    const saved = localStorage.getItem(PRESENTATION_RUNS_KEY);
    return saved ? (JSON.parse(saved) as PresentationRun[]) : [];
  } catch {
    return [];
  }
}

export function writePresentationRuns(runs: PresentationRun[]) {
  try {
    localStorage.setItem(PRESENTATION_RUNS_KEY, JSON.stringify(runs));
  } catch {
    /* storage blocked or full */
  }
}

/**
 * Keeps the FAILs of /show from dragging a robot's yield under `minYieldPct`: walking oldest to newest, a FAIL (mock
 * or real) that would push that robot's running yield below the limit is hidden. Every robot stays at or above the
 * limit, so every section made of them does too. PASS logs are never dropped. Display only: nothing is deleted.
 */
export function limitFails(logs: RobotStatusLogEntry[], minYieldPct: number): RobotStatusLogEntry[] {
  const counts = new Map<string, { pass: number; all: number }>();
  const kept: RobotStatusLogEntry[] = [];
  [...logs]
    .sort((a, b) => a.datetime.localeCompare(b.datetime))
    .forEach((log) => {
      const c = counts.get(log.robot_id) ?? { pass: 0, all: 0 };
      const isPass = log.status === "PASS";
      const units = logUnits(log);
      if (!isPass && ((c.pass / (c.all + units)) * 100 < minYieldPct)) return; // FAIL that would breach the limit
      counts.set(log.robot_id, { pass: c.pass + (isPass ? units : 0), all: c.all + units });
      kept.push(log);
    });
  return kept;
}

/** Hour of the day the generated logs start from (08:00 local). Before that hour, the work day's start is used. */
const LOGS_START_HOUR = 8;

/** Where generated logs begin: 08:00 today, or the start of the work day when it is earlier than 08:00 now. */
export function logsStart(now = Date.now()): number {
  const eight = new Date(now);
  eight.setHours(LOGS_START_HOUR, 0, 0, 0);
  return eight.getTime() <= now ? eight.getTime() : workDay(now).start.getTime();
}

/**
 * `count` random times between `from` and `to` (ms). Each hour gets its own random load (65–135 %, the hour in
 * progress scaled by how much of it has passed), so the hourly output bars differ instead of all being equal.
 */
export function randomTimes(from: number, to: number, count: number): number[] {
  const HOUR = 3_600_000;
  const buckets: { start: number; len: number; cum: number }[] = [];
  let total = 0;
  for (let s = from; s < to; s += HOUR) {
    const len = Math.min(HOUR, to - s);
    total += (len / HOUR) * (0.65 + Math.random() * 0.7);
    buckets.push({ start: s, len, cum: total });
  }
  if (!buckets.length) return Array.from({ length: count }, () => from);
  return Array.from({ length: count }, () => {
    const r = Math.random() * total;
    const b = buckets.find((x) => r <= x.cum) ?? buckets[buckets.length - 1];
    return b.start + Math.random() * b.len;
  });
}

/** Whether /show also lists the real (live) logs among the mock ones. On by default. */
export const PRESENTATION_MIX_KEY = "robot-presentation-mix-v1";

export function readPresentationMix(): boolean {
  try {
    return localStorage.getItem(PRESENTATION_MIX_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writePresentationMix(mix: boolean) {
  try {
    localStorage.setItem(PRESENTATION_MIX_KEY, mix ? "1" : "0");
  } catch {
    /* storage blocked or full */
  }
}

/** Default time the planned output (UPH) runs, local "HH:MM": 07:00 up to 17:00. Changeable in the Setup dialog. */
export const UPH_DEFAULT_START = "07:00";
export const UPH_DEFAULT_END = "17:00";
/** Minutes after midnight of a "HH:MM" time, or NaN. */
export const timeToMinutes = (time: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
/** A machine reports its output in this many batches per hour (one mock log per batch). */
const BATCHES_PER_HOUR = 12;
/** Random extra output above the plan per machine and hour (0 – 4 %). */
const UPH_EXTRA = 0.04;
/** Share of the planned output that is FAIL, random per machine and hour (yield 98.4 – 99.8 %): low enough to keep every machine at 98 % yield or better. */
const UPH_FAIL_SHARE = { min: 0.002, max: 0.016 };

/**
 * Mock logs that follow the planned output of each section: every hour from `start` up to `end` ("HH:MM", within the work day that
 * begins at `dayStart`; an end at or before the start runs past midnight; a last part-hour gets its share of the UPH),
 * a section makes its `sectionUph` units (PASS + FAIL) or a little more (random, up to +4 %), split evenly over its machines and reported in
 * batches (a log with `qty` units). The FAIL share is random (0.2 – 1.6 %), so the yield varies but stays at 98 % or better.
 * Logs are timed ahead as well; /show shows each one once its time has come. Display only: built in memory, never saved.
 * The random numbers are seeded with `dayStart`, so every load of the same work day shows the same logs.
 */
/** Small seeded random generator (mulberry32): the same seed gives the same numbers. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildUphLogs(
  sections: { machineIds: string[]; sectionUph?: number }[],
  dayStart: number,
  start = UPH_DEFAULT_START,
  end = UPH_DEFAULT_END,
  /**
   * Machines that are off, with the time (ms) they went off: nothing after it, so their section loses their share
   * (UPH / machines) of its output from then on; the logs before it stay. -Infinity: off all day (time unknown).
   */
  offSince: ReadonlyMap<string, number> = new Map(),
): RobotStatusLogEntry[] {
  const HOUR = 3_600_000;
  const MIN = 60_000;
  const day = new Date(dayStart);
  const dayMin = day.getHours() * 60 + day.getMinutes();
  const startMin = timeToMinutes(start);
  const endMin = timeToMinutes(end);
  if (Number.isNaN(startMin) || Number.isNaN(endMin)) return [];
  const from = (((startMin - dayMin) % 1440) + 1440) % 1440; // minutes after dayStart
  let to = (((endMin - dayMin) % 1440) + 1440) % 1440;
  if (to <= from) to += 1440;
  to = Math.min(to, 1440); // stay inside the work day
  const slots: { at: number; len: number }[] = []; // hour slots: start time and length in ms
  for (let m = from; m < to; m += 60) slots.push({ at: dayStart + m * MIN, len: Math.min(60, to - m) * MIN });
  const random = seededRandom(Math.floor(dayStart / 1000));
  const out: RobotStatusLogEntry[] = [];
  for (const section of sections) {
    const perHour = section.sectionUph ?? 0;
    const n = section.machineIds.length;
    if (!perHour || !n) continue;
    section.machineIds.forEach((machineId) => {
      const robot_id = machineId; // the machine id: /show maps it to the machine's real robotID when it is shown
      slots.forEach(({ at: slotStart, len }, h) => {
        // Never under the planned output (rounded up per machine), random up to UPH_EXTRA above it, so totals aren't round.
        const units = Math.ceil((perHour / n) * (len / HOUR) * (1 + random() * UPH_EXTRA));
        const fails = Math.round(units * (UPH_FAIL_SHARE.min + random() * (UPH_FAIL_SHARE.max - UPH_FAIL_SHARE.min))); // random per machine and hour
        // Cut only after drawing its random numbers, so switching one machine off doesn't change the others' output.
        const offAt = offSince.get(machineId) ?? Infinity;
        // Every FAIL of the hour is logged at its end, just before the last PASS unit: the running yield is then
        // never under the hour's own yield, so limitFails keeps it and the hour adds up to the planned output.
        for (let b = 0; b < BATCHES_PER_HOUR; b++) {
          const batchUnits = Math.floor(units / BATCHES_PER_HOUR) + (b < units % BATCHES_PER_HOUR ? 1 : 0);
          const last = b === BATCHES_PER_HOUR - 1;
          const failUnits = last ? fails : 0;
          const at = slotStart + ((b + 1) * len) / BATCHES_PER_HOUR - 1000; // end of the batch
          const id = `uph3-${machineId}-${h}-${b}`;
          const log = (suffix: string, status: "PASS" | "FAIL", t: number, qty: number) => {
            if (qty > 0 && t <= offAt) out.push({ id: id + suffix, robot_id, status, failDetail: status === "FAIL" ? "Mock sensor alignment warning" : "", datetime: new Date(t).toISOString(), qty });
          };
          const passUnits = batchUnits - failUnits;
          if (last) {
            log("", "PASS", at - 2000, passUnits - 1); // then the FAILs, then one more PASS so the robot ends the hour PASS
            log("-f", "FAIL", at - 1000, failUnits);
            log("-p", "PASS", at, 1);
          } else log("", "PASS", at, passUnits);
        }
      });
    });
  }
  return out;
}
