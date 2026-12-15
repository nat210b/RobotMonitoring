import { listResponse } from "@/app/lib/api.server";
import { listImageFiles, toSectionImage } from "@/app/lib/sectionImages.server";

/** GET /api/v1/section-images — every section's uploaded images, in step order. */
export function GET() {
  return listResponse("GET /api/v1/section-images", "Could not load images.", async () => ({ images: (await listImageFiles()).map(toSectionImage) }), true);
}
