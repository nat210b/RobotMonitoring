import "server-only";
import { GridFSBucket, ObjectId, type GridFSFile } from "mongodb";
import { pipeUpload, readContentType, readDimension, readFilename, rejectBadUpload } from "./api.server";
import { getDb } from "./mongodb";
import { ALLOWED_SECTION_IMAGE_TYPES, MAX_SECTION_IMAGE_BYTES, type SectionImage } from "./sectionImages";

/** Section/part images live in MongoDB GridFS (bucket "sectionImages"), tagged with sectionId and the step's order in metadata. */
const BUCKET = "sectionImages";

async function bucket() {
  return new GridFSBucket(await getDb(), { bucketName: BUCKET });
}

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

/**
 * Store an upload request as a step of `sectionId` at position `order`.
 * Body: raw image bytes; headers: Content-Type (png/jpeg/webp/gif/avif), X-Filename, optional X-Width / X-Height.
 * Returns the saved image, or the error response to send.
 */
export async function receiveImage(req: Request, sectionId: string, order: number): Promise<SectionImage | Response> {
  const contentType = readContentType(req);
  if (!ALLOWED_SECTION_IMAGE_TYPES.has(contentType)) {
    return Response.json({ error: "Upload a PNG, JPEG, WebP, GIF, or AVIF image." }, { status: 415 });
  }
  const rejected = rejectBadUpload(req, "Image", MAX_SECTION_IMAGE_BYTES);
  if (rejected) return rejected;

  const upload = (await bucket()).openUploadStream(readFilename(req, "image"), {
    metadata: { sectionId, order, contentType, width: readDimension(req, "x-width"), height: readDimension(req, "x-height") },
  });
  const failed = await pipeUpload(req, upload, { noun: "Image", maxBytes: MAX_SECTION_IMAGE_BYTES, route: `Saving an image of section ${sectionId}`, failMessage: "Could not save the image." });
  if (failed) return failed;
  const saved = await findImageFile(sectionId, upload.id.toString());
  return toSectionImage(saved!);
}
