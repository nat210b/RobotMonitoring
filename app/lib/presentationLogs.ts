import { workDay, type RobotStatusLogEntry } from "./robotStatus";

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
      if (!isPass && ((c.pass / (c.all + 1)) * 100 < minYieldPct)) return; // FAIL that would breach the limit
      counts.set(log.robot_id, { pass: c.pass + (isPass ? 1 : 0), all: c.all + 1 });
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
