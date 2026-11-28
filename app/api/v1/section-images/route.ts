import { listImageFiles, toSectionImage } from "@/app/lib/sectionImages.server";

/** GET /api/v1/section-images — every section's uploaded images, in step order. */
export async function GET() {
  try {
    return Response.json({ images: (await listImageFiles()).map(toSectionImage) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/v1/section-images failed", err);
    return Response.json({ error: "Could not load images." }, { status: 500 });
  }
}
