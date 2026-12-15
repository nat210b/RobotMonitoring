import { listResponse } from "@/app/lib/api.server";
import { listPanoramaFiles, toPanorama } from "@/app/lib/sectionPanoramas.server";

/** GET /api/v1/section-panoramas — every section's uploaded 360° points (a section may have several). */
export function GET() {
  return listResponse("GET /api/v1/section-panoramas", "Could not load panoramas.", async () => ({ panoramas: (await listPanoramaFiles()).map(toPanorama) }), true);
}
