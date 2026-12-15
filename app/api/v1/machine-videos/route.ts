import { listResponse } from "@/app/lib/api.server";
import { listVideoFiles, toVideo } from "@/app/lib/machineVideos.server";

/** GET /api/v1/machine-videos — the uploaded video of each machine type (newest per type). */
export function GET() {
  return listResponse("GET /api/v1/machine-videos", "Could not load videos.", async () => ({ videos: (await listVideoFiles()).map(toVideo) }), true);
}
