import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ROOM_SECTIONS } from "@/app/component/room/floorPlan";
import { MAX_PANORAMA_VIDEO_BYTES, type SectionPanorama } from "@/app/lib/sectionPanoramas";
import { deletePoint, findPoint, openDownload, openUpload, toPanorama, updateLinks } from "@/app/lib/sectionPanoramas.server";

/** Every room section; each can have one or more 360° points. */
const SECTION_IDS = new Set<string>(ROOM_SECTIONS.map((s) => s.id));

type Ctx = { params: Promise<{ sectionId: string; pointId: string }> };

async function knownSection(ctx: Ctx) {
  const { sectionId } = await ctx.params;
  return SECTION_IDS.has(sectionId) ? sectionId : null;
}

const unknownSection = () => Response.json({ error: "Unknown section." }, { status: 404 });
const unknownPoint = () => Response.json({ error: "Unknown 360° point." }, { status: 404 });
const tooLarge = () => Response.json({ error: `Video is too large (max ${MAX_PANORAMA_VIDEO_BYTES / 1024 / 1024} MB).` }, { status: 413 });

/** GET /api/v1/section-panoramas/:sectionId/:pointId — streams the point's 360° video (supports Range, so it can seek). */
export async function GET(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  const file = await findPoint(sectionId, pointId);
  if (!file) return unknownPoint();

  const size = file.length;
  let start = 0;
  let end = size - 1;
  let status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(end, Number(m[2]));
    } else {
      start = Math.max(0, size - Number(m[2])); // suffix range: the last N bytes
    }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    status = 206;
  }
  const stream = await openDownload(file, start, end + 1);
  const headers: Record<string, string> = {
    "Content-Type": file.metadata?.contentType ?? "video/mp4",
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Cache-Control": "private, no-cache",
  };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(Readable.toWeb(stream) as ReadableStream, { status, headers });
}

/**
 * PUT /api/v1/section-panoramas/:sectionId/:pointId — replace an existing point's 360° video (the point
 * must already exist; use POST on the section to add a new point). Body: the raw video file; headers:
 * Content-Type (video/*), X-Filename, X-Width, X-Height (frame size).
 */
export async function PUT(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  const current = await findPoint(sectionId, pointId);
  if (!current) return unknownPoint();

  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("video/")) return Response.json({ error: "Upload a video file (mp4, webm or mov)." }, { status: 415 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_PANORAMA_VIDEO_BYTES) return tooLarge();
  if (!req.body) return Response.json({ error: "Request body is empty." }, { status: 400 });

  const width = Number(req.headers.get("x-width") ?? 0);
  const height = Number(req.headers.get("x-height") ?? 0);
  // No 2:1 check: see POST on the section route.
  if (!width || !height) return Response.json({ error: "Missing video dimensions." }, { status: 400 });

  let filename = "panorama";
  try {
    filename = decodeURIComponent(req.headers.get("x-filename") ?? "") || filename;
  } catch {
    // keep the default name
  }

  const order = current.metadata?.order ?? 0;
  const links = current.metadata?.links ?? []; // a replace keeps the point's hand-placed hotspots
  const upload = await openUpload(filename.slice(0, 200), sectionId, pointId, order, contentType, width, height, links);
  let received = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      cb(received > MAX_PANORAMA_VIDEO_BYTES ? new Error("too large") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]), limit, upload);
  } catch (err) {
    await upload.abort().catch(() => {});
    if (err instanceof Error && err.message === "too large") return tooLarge();
    console.error(`PUT /api/v1/section-panoramas/${sectionId}/${pointId} failed`, err);
    return Response.json({ error: "Could not save the video." }, { status: 500 });
  }
  await deletePoint(sectionId, pointId, upload.id); // the new upload replaces the old one
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}

/**
 * PATCH /api/v1/section-panoramas/:sectionId/:pointId — replace the point's hand-placed hotspots (added /
 * removed in the 360° viewer). Body: { links: PanoramaLink[] }. Doesn't touch the video itself.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  if (!(await findPoint(sectionId, pointId))) return unknownPoint();

  let body: { links?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!Array.isArray(body.links)) return Response.json({ error: "links must be an array." }, { status: 400 });
  const links: SectionPanorama["links"] = [];
  for (const raw of body.links) {
    const { id, targetSectionId, targetPointId, phi, theta } = (raw ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || typeof targetSectionId !== "string" || typeof targetPointId !== "string" || typeof phi !== "number" || typeof theta !== "number") {
      return Response.json({ error: "Invalid link." }, { status: 400 });
    }
    links.push({ id, targetSectionId, targetPointId, phi, theta });
  }

  await updateLinks(sectionId, pointId, links);
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}

/** DELETE /api/v1/section-panoramas/:sectionId/:pointId — remove the point entirely. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  await deletePoint(sectionId, pointId);
  return Response.json({ ok: true });
}
