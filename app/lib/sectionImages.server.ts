import "server-only";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { GridFSBucket, ObjectId, type GridFSFile } from "mongodb";
import { ROOM_SECTIONS } from "@/app/component/room/floorPlan";
import { getDb } from "./mongodb";
import { ALLOWED_SECTION_IMAGE_TYPES, MAX_SECTION_IMAGE_BYTES, type SectionImage } from "./sectionImages";

/** Section/part images live in MongoDB GridFS (bucket "sectionImages"), tagged with sectionId and the step's order in metadata. */
const BUCKET = "sectionImages";

async function bucket() {
  return new GridFSBucket(await getDb(), { bucketName: BUCKET });
}

const SECTION_IDS = new Set<string>(ROOM_SECTIONS.map((s) => s.id));

export const isKnownSection = (sectionId: string) => SECTION_IDS.has(sectionId);

export const toSectionImage = (f: GridFSFile): SectionImage => ({
  sectionId: f.metadata?.sectionId,
  imageId: f._id.toHexString(),
  order: f.metadata?.order ?? 0, // images stored before sections had steps have no order: they come first
  filename: f.filename,
  contentType: f.metadata?.contentType ?? "image/png",
  width: f.metadata?.width ?? 0,
  height: f.metadata?.height ?? 0,
  size: f.length,
  updatedAt: f.uploadDate.toISOString(),
});

/** The images of `sectionId` (or of every section when no id is given), in step order. */
export async function listImageFiles(sectionId?: string): Promise<GridFSFile[]> {
  return (await bucket())
    .find(sectionId ? { "metadata.sectionId": sectionId } : {})
    .sort({ "metadata.order": 1, uploadDate: 1 })
    .toArray();
}

/** One image of a section, or undefined if it doesn't exist (removed, replaced, or a malformed id). */
export async function findImageFile(sectionId: string, imageId: string): Promise<GridFSFile | undefined> {
  if (!ObjectId.isValid(imageId)) return undefined;
  const files = await (await bucket()).find({ _id: new ObjectId(imageId), "metadata.sectionId": sectionId }).toArray();
  return files[0];
}

/** Stream the stored image bytes. */
export async function openImageDownload(file: GridFSFile) {
  return (await bucket()).openDownloadStream(file._id);
}

export async function deleteImageFile(file: GridFSFile) {
  await (await bucket()).delete(file._id);
}

/** Save the section's step order: `files` as they should now be shown, first step first. */
export async function saveImageOrder(files: GridFSFile[]) {
  const collection = (await getDb()).collection(`${BUCKET}.files`);
  await collection.bulkWrite(files.map((f, order) => ({ updateOne: { filter: { _id: f._id }, update: { $set: { "metadata.order": order } } } })));
}

const tooLarge = () => Response.json({ error: `Image is too large (max ${MAX_SECTION_IMAGE_BYTES / 1024 / 1024} MB).` }, { status: 413 });

function parseDim(raw: string | null): number {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/**
 * Store an upload request as a step of `sectionId` at position `order`.
 * Body: raw image bytes; headers: Content-Type (png/jpeg/webp/gif/avif), X-Filename, optional X-Width / X-Height.
 * Returns the saved image, or the error response to send.
 */
export async function receiveImage(req: Request, sectionId: string, order: number): Promise<SectionImage | Response> {
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_SECTION_IMAGE_TYPES.has(contentType)) {
    return Response.json({ error: "Upload a PNG, JPEG, WebP, GIF, or AVIF image." }, { status: 415 });
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_SECTION_IMAGE_BYTES) return tooLarge();
  if (!req.body) return Response.json({ error: "Request body is empty." }, { status: 400 });

  let filename = "image";
  try {
    filename = decodeURIComponent(req.headers.get("x-filename") ?? "") || filename;
  } catch {
    // keep the default name
  }

  const upload = (await bucket()).openUploadStream(filename.slice(0, 200), {
    metadata: { sectionId, order, contentType, width: parseDim(req.headers.get("x-width")), height: parseDim(req.headers.get("x-height")) },
  });
  let received = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      cb(received > MAX_SECTION_IMAGE_BYTES ? new Error("too large") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]), limit, upload);
  } catch (err) {
    await upload.abort().catch(() => {});
    if (err instanceof Error && err.message === "too large") return tooLarge();
    console.error(`Saving an image of section ${sectionId} failed`, err);
    return Response.json({ error: "Could not save the image." }, { status: 500 });
  }
  const saved = await findImageFile(sectionId, upload.id.toString());
  return toSectionImage(saved!);
}
