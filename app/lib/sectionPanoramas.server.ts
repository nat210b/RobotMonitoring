import "server-only";
import { GridFSBucket, type GridFSFile } from "mongodb";
import { getDb } from "./mongodb";
import type { SectionPanorama } from "./sectionPanoramas";

/** Panoramas live in MongoDB GridFS (bucket "sectionPanoramas"), tagged with the section and point id in metadata. */
async function bucket() {
  return new GridFSBucket(await getDb(), { bucketName: "sectionPanoramas" });
}

export const toPanorama = (f: GridFSFile): SectionPanorama => ({
  sectionId: f.metadata?.sectionId,
  pointId: f.metadata?.pointId,
  order: f.metadata?.order ?? 0,
  filename: f.filename,
  contentType: f.metadata?.contentType ?? "video/mp4",
  width: f.metadata?.width ?? 0,
  height: f.metadata?.height ?? 0,
  size: f.length,
  updatedAt: f.uploadDate.toISOString(),
  links: f.metadata?.links ?? [],
});

/** Newest file of every point of `sectionId`, or of every point of every section when no id is given. */
export async function listPanoramaFiles(sectionId?: string): Promise<GridFSFile[]> {
  const files = await (await bucket()).find(sectionId ? { "metadata.sectionId": sectionId } : {}).sort({ uploadDate: -1 }).toArray();
  const seen = new Set<string>();
  return files.filter((f) => {
    const key = `${f.metadata?.sectionId}:${f.metadata?.pointId}`;
    return !seen.has(key) && seen.add(key);
  });
}

/** Every stored file of one point (newest first), so a replace/remove can find what to keep or delete. */
async function listPointFiles(sectionId: string, pointId: string): Promise<GridFSFile[]> {
  return (await bucket()).find({ "metadata.sectionId": sectionId, "metadata.pointId": pointId }).sort({ uploadDate: -1 }).toArray();
}

/** The point's current file, or undefined if it doesn't exist (removed, or never uploaded). */
export async function findPoint(sectionId: string, pointId: string): Promise<GridFSFile | undefined> {
  return (await listPointFiles(sectionId, pointId))[0];
}

/** `links` carries over a replaced point's hotspots (a new upload is a new GridFS file, so its metadata
 * starts empty unless the caller passes the previous file's links along). */
export async function openUpload(filename: string, sectionId: string, pointId: string, order: number, contentType: string, width: number, height: number, links: SectionPanorama["links"] = []) {
  return (await bucket()).openUploadStream(filename, { metadata: { sectionId, pointId, order, contentType, width, height, links } });
}

/** Stream bytes [start, endExclusive) of a stored video, so the player can seek (HTTP Range). */
export async function openDownload(file: GridFSFile, start: number, endExclusive: number) {
  return (await bucket()).openDownloadStream(file._id, { start, end: endExclusive });
}

/** Delete every stored file of a point except `keepId` (used right after a replace upload). */
export async function deletePoint(sectionId: string, pointId: string, keepId?: GridFSFile["_id"]) {
  const b = await bucket();
  for (const f of await listPointFiles(sectionId, pointId)) {
    if (!keepId || !f._id.equals(keepId)) await b.delete(f._id);
  }
}

/** Replace a point's hotspots (added / removed in the 360° viewer) without touching its video. */
export async function updateLinks(sectionId: string, pointId: string, links: SectionPanorama["links"]) {
  const db = await getDb();
  await db.collection("sectionPanoramas.files").updateOne({ "metadata.sectionId": sectionId, "metadata.pointId": pointId }, { $set: { "metadata.links": links } });
}
