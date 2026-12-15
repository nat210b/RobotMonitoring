import { listResponse } from "@/app/lib/api.server";
import { listRobots } from "@/app/lib/robots.server";

/** GET /api/v1/robots — every robot record, ordered by runningNo. */
export function GET() {
  return listResponse("GET /api/v1/robots", "Could not load robots from the database.", async () => ({ robots: await listRobots() }));
}
