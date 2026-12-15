import { isKnownSection } from "@/app/lib/api.server";
import { listImageFiles, receiveImage, saveImageOrder, toSectionImage } from "@/app/lib/sectionImages.server";

type Ctx = { params: Promise<{ sectionId: string }> };

const unknown = () => Response.json({ error: "Unknown section." }, { status: 404 });

/**
 * POST /api/v1/section-images/:sectionId — add an image as the section's last production step.
 * Body: raw image bytes; headers: Content-Type (png/jpeg/webp/gif/avif), X-Filename, optional X-Width / X-Height.
 */
export async function POST(req: Request, ctx: Ctx) {
  const { sectionId } = await ctx.params;
  if (!isKnownSection(sectionId)) return unknown();
  const last = (await listImageFiles(sectionId)).at(-1);
  const result = await receiveImage(req, sectionId, last ? (last.metadata?.order ?? 0) + 1 : 0);
  return result instanceof Response ? result : Response.json({ image: result });
}

/**
 * PATCH /api/v1/section-images/:sectionId — reorder the section's steps.
 * Body: `{ "imageIds": [...] }`, every image of the section exactly once, first step first.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const { sectionId } = await ctx.params;
  if (!isKnownSection(sectionId)) return unknown();
  const body: unknown = await req.json().catch(() => null);
  const imageIds = typeof body === "object" && body !== null && "imageIds" in body ? body.imageIds : null;
  if (!Array.isArray(imageIds) || !imageIds.every((id): id is string => typeof id === "string")) {
    return Response.json({ error: "Send the image ids in their new order." }, { status: 400 });
  }
  try {
    const files = new Map((await listImageFiles(sectionId)).map((f) => [f._id.toHexString(), f]));
    if (imageIds.length !== files.size || new Set(imageIds).size !== files.size || !imageIds.every((id) => files.has(id))) {
      return Response.json({ error: "The images of this section have changed. Reload and try again." }, { status: 422 });
    }
    if (imageIds.length) await saveImageOrder(imageIds.map((id) => files.get(id)!));
    return Response.json({ images: (await listImageFiles(sectionId)).map(toSectionImage) });
  } catch (err) {
    console.error(`PATCH /api/v1/section-images/${sectionId} failed`, err);
    return Response.json({ error: "Could not save the order." }, { status: 500 });
  }
}
