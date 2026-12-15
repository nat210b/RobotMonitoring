import { Readable } from "node:stream";
import { isKnownSection } from "@/app/lib/api.server";
import { deleteImageFile, findImageFile, openImageDownload, receiveImage } from "@/app/lib/sectionImages.server";

type Ctx = { params: Promise<{ sectionId: string; imageId: string }> };

async function findImage(ctx: Ctx) {
  const { sectionId, imageId } = await ctx.params;
  if (!isKnownSection(sectionId)) return null;
  const file = await findImageFile(sectionId, imageId);
  return file ? { sectionId, file } : null;
}

const missing = () => Response.json({ error: "This image no longer exists. Reload and try again." }, { status: 404 });

/** GET /api/v1/section-images/:sectionId/:imageId — serves one step's image. */
export async function GET(_req: Request, ctx: Ctx) {
  const found = await findImage(ctx);
  if (!found) return missing();
  const stream = await openImageDownload(found.file);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": found.file.metadata?.contentType ?? "image/png",
      "Content-Length": String(found.file.length),
      "X-Content-Type-Options": "nosniff",
      // A replaced image gets a new id, so these bytes never change.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/** PUT /api/v1/section-images/:sectionId/:imageId — replace a step's image, keeping its position (same body and headers as an add). */
export async function PUT(req: Request, ctx: Ctx) {
  const found = await findImage(ctx);
  if (!found) return missing();
  const result = await receiveImage(req, found.sectionId, found.file.metadata?.order ?? 0);
  if (result instanceof Response) return result; // the old image stays
  await deleteImageFile(found.file);
  return Response.json({ image: result });
}

/** DELETE /api/v1/section-images/:sectionId/:imageId — remove one step. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const found = await findImage(ctx);
  if (!found) return missing();
  await deleteImageFile(found.file);
  return Response.json({ ok: true });
}
