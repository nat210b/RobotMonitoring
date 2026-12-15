/**
 * SIMULATED status log for the /sample page (same screen as the main page, ~10,000 results for a load /
 * layout test). Not real robot data: it is display only, nothing is saved to the database.
 * Generated from a fixed seed, so the same robots and work day always give the same rows.
 * Keep this file free of server-only code.
 */
import type { InspectionStatus, RobotStatusLogEntry } from "./robotStatus";

export const SAMPLE_COUNT = 9_876;
/** Share of results that fail on average: "few fails". */
const FAIL_RATE = 0.012;
const SEED = 20261203;

const FAIL_DETAILS = [
  "Gripper position out of tolerance",
  "Vision check: part not detected",
  "Torque above limit",
  "Cycle time exceeded",
  "Sensor signal lost",
  "Feed jam at pick point",
] as const;

/** Small, fast seeded PRNG (mulberry32): same seed, same sequence. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * SAMPLE_COUNT results spread evenly over [from, until) (the current work day so far), for the given robots.
 * Newest first, like the live log.
 */
export function generateSampleLogs(robotIds: string[], from: number, until: number): RobotStatusLogEntry[] {
  if (!robotIds.length || until <= from) return [];
  const rand = mulberry32(SEED);
  const step = (until - from) / SAMPLE_COUNT;
  const logs: RobotStatusLogEntry[] = [];
  for (let i = SAMPLE_COUNT - 1; i >= 0; i--) {
    const status: InspectionStatus = rand() < FAIL_RATE ? "FAIL" : "PASS";
    logs.push({
      id: `sample-${i}`,
      robot_id: robotIds[Math.floor(rand() * robotIds.length)],
      status,
      failDetail: status === "FAIL" ? FAIL_DETAILS[Math.floor(rand() * FAIL_DETAILS.length)] : "",
      datetime: new Date(from + Math.floor(i * step)).toISOString(),
    });
  }
  return logs;
}
