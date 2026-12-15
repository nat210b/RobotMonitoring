import { ROOM_LAYOUT, ROOM_SECTIONS } from "@/app/component/room/floorPlan";
import { pipeUpload, readContentType, readFilename, rangeResponse, rejectBadUpload } from "@/app/lib/api.server";
import { MAX_VIDEO_BYTES } from "@/app/lib/machineVideos";
import { deleteVideos, listVideoFiles, openDownload, openUpload, toVideo } from "@/app/lib/machineVideos.server";

/**
 * Keys that can hold a video: every machine type (shared by its machines) and every section id (that
 * section's own video). Types are upper-case names and section ids lower-case slugs, so they never clash.
 */
const MACHINE_TYPES = new Set<string>([...ROOM_LAYOUT.map((m) => m.type), ...ROOM_SECTIONS.map((s) => s.id)]);

type Ctx = { params: Promise<{ type: string }> };

async function knownType(ctx: Ctx) {
  const { type } = await ctx.params;
  return MACHINE_TYPES.has(type) ? type : null;
}

const unknown = () => Response.json({ error: "Unknown machine type." }, { status: 404 });

/** GET /api/v1/machine-videos/:type — streams the type's video (supports Range, so it can seek). */
export async function GET(req: Request, ctx: Ctx) {
  const type = await knownType(ctx);
  if (!type) return unknown();
  const file = (await listVideoFiles(type))[0];
  if (!file) return Response.json({ error: "No video uploaded for this machine type." }, { status: 404 });

  return rangeResponse(req, file, openDownload, "video/mp4");
}

/**
 * PUT /api/v1/machine-videos/:type — upload (or replace) the video shared by every machine of this
 * type. Body: the raw video file; headers: Content-Type (video/*), X-Filename (URL-encoded name).
 */
export async function PUT(req: Request, ctx: Ctx) {
  const type = await knownType(ctx);
  if (!type) return unknown();
  const contentType = readContentType(req);
  if (!contentType.startsWith("video/")) return Response.json({ error: "Upload a video file (mp4, webm, ogg or mov)." }, { status: 415 });
  const rejected = rejectBadUpload(req, "Video", MAX_VIDEO_BYTES);
  if (rejected) return rejected;

  const upload = await openUpload(readFilename(req, "video"), type, contentType);
  const failed = await pipeUpload(req, upload, { noun: "Video", maxBytes: MAX_VIDEO_BYTES, route: `PUT /api/v1/machine-videos/${type}`, failMessage: "Could not save the video." });
  if (failed) return failed;
  await deleteVideos(type, upload.id); // the new upload replaces the old one
  const saved = (await listVideoFiles(type))[0];
  return Response.json({ video: toVideo(saved) });
}

/** DELETE /api/v1/machine-videos/:type — remove the type's video. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const type = await knownType(ctx);
  if (!type) return unknown();
  await deleteVideos(type);
  return Response.json({ ok: true });
}
