import { listPanoramaFiles, toPanorama } from "@/app/lib/sectionPanoramas.server";

/** GET /api/v1/section-panoramas — every section's uploaded 360° points (a section may have several). */
export async function GET() {
  try {
    return Response.json({ panoramas: (await listPanoramaFiles()).map(toPanorama) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/v1/section-panoramas failed", err);
    return Response.json({ error: "Could not load panoramas." }, { status: 500 });
  }
}
