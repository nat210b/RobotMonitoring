import "server-only";
import type { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import { getDb } from "./mongodb";
import { workDay, type RobotStatusInput, type RobotStatusLogEntry } from "./robotStatus";
import type { RobotStatus } from "./robots";

let indexesReady: Promise<unknown> | undefined;

/**
 * Indexes the status log is read by: the newest results of one robot (the periodic status sweep asks for each
 * robot every few seconds, under either field name) and the results of a day. Created once per process; a
 * no-op when they already exist.
 */
function ensureStatusIndexes(db: Db) {
  const col = db.collection("robotStatus");
  indexesReady ??= Promise.all([
    col.createIndex({ robotID: 1, datetime: -1 }),
    col.createIndex({ robot_id: 1, datetime: -1 }),
    col.createIndex({ datetime: -1 }),
  ]).catch((err) => {
    indexesReady = undefined;
    console.error("[robot-status] could not create indexes", err);
  });
  return indexesReady;
}

export class UnknownRobotError extends Error {
  constructor(robotId: string) {
    super(`Robot "${robotId}" is not registered in the robots collection.`);
  }
}

/**
 * Inserts one inspection result into `robotStatus`, but only when its robot_id matches the
 * robotID of an existing record in `robots`. MongoDB's $jsonSchema validator can't look at
 * another collection, so this check has to live here: writers must go through the API.
 */
export async function insertRobotStatus(input: RobotStatusInput): Promise<{ id: string }> {
  const db = await getDb();
  const robot = await db.collection("robots").findOne({ robotID: input.robot_id }, { projection: { _id: 1 } });
  if (!robot) throw new UnknownRobotError(input.robot_id);

  const { insertedId } = await db.collection<RobotStatusInput & { _id?: ObjectId }>("robotStatus").insertOne({ ...input });
  await syncRobotStatus(input.robot_id);
  return { id: insertedId.toHexString() };
}

/** This many FAIL results in a row put a robot into MAINTAIN. */
export const MAINTAIN_AFTER_FAILS = 5;

/**
 * Brings a robot's robotStatus in line with its inspection log of the current work day (the same rules /show
 * uses). Earlier days' results don't count, so with no result today the status stays as it is (a robot in
 * MAINTAIN stays there until a PASS).
 *  - the latest result is PASS: the robot goes to PASS (a single PASS also ends FAIL / MAINTAIN);
 *  - the latest MAINTAIN_AFTER_FAILS results are all FAIL: the robot goes to MAINTAIN;
 *  - otherwise the latest result is FAIL: the robot goes to FAIL, unless it is already in MAINTAIN
 *    (a robot under maintenance stays there until a PASS).
 * Returns the status it changed the robot to, or null if nothing changed.
 * updatedAt is left alone: it tracks when the robot last reported, which the power check relies on.
 */
export async function syncRobotStatus(robotId: string): Promise<RobotStatus | null> {
  const db = await getDb();
  await ensureStatusIndexes(db);
  const { start, end } = workDay(Date.now());
  const latest = await db
    .collection("robotStatus")
    .find({ $or: [{ robotID: robotId }, { robot_id: robotId }], datetime: { $gte: start, $lt: end } }, { projection: { status: 1 } })
    .sort({ datetime: -1 })
    .limit(MAINTAIN_AFTER_FAILS)
    .toArray();
  const robots = db.collection("robots");
  if (latest[0]?.status === "PASS") {
    const r = await robots.updateOne({ robotID: robotId, robotStatus: { $ne: "PASS" } }, { $set: { robotStatus: "PASS" } });
    return r.modifiedCount ? "PASS" : null;
  }
  if (latest.length === MAINTAIN_AFTER_FAILS && latest.every((d) => d.status === "FAIL")) {
    const r = await robots.updateOne({ robotID: robotId, robotStatus: { $ne: "MAINTAIN" } }, { $set: { robotStatus: "MAINTAIN" } });
    return r.modifiedCount ? "MAINTAIN" : null;
  }
  if (latest[0]?.status === "FAIL") {
    const r = await robots.updateOne({ robotID: robotId, robotStatus: { $nin: ["FAIL", "MAINTAIN"] } }, { $set: { robotStatus: "FAIL" } });
    return r.modifiedCount ? "FAIL" : null;
  }
  return null;
}

/**
 * Applies syncRobotStatus to every robot. The rules normally run when a result is posted through the
 * API, but results written straight into MongoDB skip that, so the server also sweeps periodically.
 * Returns how many robots changed status.
 */
export async function syncAllRobotStatuses(): Promise<Record<RobotStatus, number>> {
  const db = await getDb();
  const ids = await db.collection("robots").distinct("robotID");
  const changed = { PASS: 0, FAIL: 0, MAINTAIN: 0 };
  for (const id of ids) {
    if (typeof id !== "string") continue;
    const to = await syncRobotStatus(id);
    if (to) changed[to]++;
  }
  return changed;
}

/**
 * Latest inspection results from `robotStatus`, newest first. `limit` only applies without `since`: a
 * `since` cutoff (the dashboard's local midnight) means every result of that day is wanted for accurate
 * PASS/FAIL counts, not just the most recent `limit` of them.
 */
export async function listRobotStatusLog(limit = 200, since?: Date): Promise<RobotStatusLogEntry[]> {
  const db = await getDb();
  await ensureStatusIndexes(db);
  let cursor = db
    // Existing documents name the robot `robotID` (like the robots collection); older code wrote `robot_id`.
    .collection<Omit<RobotStatusInput, "robot_id"> & { _id: ObjectId; robot_id?: string; robotID?: string }>("robotStatus")
    .find(since ? { datetime: { $gte: since } } : {})
    .sort({ datetime: -1 });
  if (!since) cursor = cursor.limit(limit);
  const docs = await cursor.toArray();
  return docs.map((d) => ({
    id: d._id.toHexString(),
    robot_id: String(d.robotID ?? d.robot_id ?? ""),
    status: d.status,
    failDetail: d.failDetail ?? "",
    datetime: new Date(d.datetime).toISOString(),
  }));
}
