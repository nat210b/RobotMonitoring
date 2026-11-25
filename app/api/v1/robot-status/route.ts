import { validateRobotStatusInput } from "@/app/lib/robotStatus";
import { insertRobotStatus, listRobotStatusLog, UnknownRobotError } from "@/app/lib/robotStatus.server";

/**
 * GET /api/v1/robot-status — latest inspection results, newest first.
 * Optional ?since=<ISO date>: only results at or after that time (the dashboard sends local midnight).
 */
export async function GET(req: Request) {
  const sinceParam = new URL(req.url).searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  if (since && Number.isNaN(since.getTime())) return Response.json({ error: "since must be an ISO date string." }, { status: 400 });
  try {
    return Response.json({ logs: await listRobotStatusLog(undefined, since) });
  } catch (err) {
    console.error("GET /api/v1/robot-status failed", err);
    return Response.json({ error: "Could not load the status log." }, { status: 500 });
  }
}

/**
 * POST /api/v1/robot-status — record one inspection result.
 * Body: { robot_id, status: "PASS" | "FAIL", failDetail?, datetime? (ISO, defaults to now) }
 * Rejected with 422 unless robot_id matches the robotID of a record in the `robots` collection.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  const input = validateRobotStatusInput(body);
  if (!input.ok) return Response.json({ error: "Invalid inspection result.", fields: input.errors }, { status: 400 });

  try {
    const { id } = await insertRobotStatus(input.value);
    return Response.json({ id, ...input.value }, { status: 201 });
  } catch (err) {
    if (err instanceof UnknownRobotError) {
      return Response.json({ error: err.message, fields: { robot_id: err.message } }, { status: 422 });
    }
    console.error("POST /api/v1/robot-status failed", err);
    return Response.json({ error: "Could not save to the database." }, { status: 500 });
  }
}
