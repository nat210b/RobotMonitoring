import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ROOM_SECTIONS } from "@/app/component/room/floorPlan";
import { MAX_PANORAMA_VIDEO_BYTES } from "@/app/lib/sectionPanoramas";
import { findPoint, listPanoramaFiles, openUpload, toPanorama } from "@/app/lib/sectionPanoramas.server";

/** Every room section; each can have one or more 360° points. */
const SECTION_IDS = new Set<string>(ROOM_SECTIONS.map((s) => s.id));

type Ctx = { params: Promise<{ sectionId: string }> };

async function knownSection(ctx: Ctx) {
  const { sectionId } = await ctx.params;
  return SECTION_IDS.has(sectionId) ? sectionId : null;
}

const unknown = () => Response.json({ error: "Unknown section." }, { status: 404 });
const tooLarge = () => Response.json({ error: `Video is too large (max ${MAX_PANORAMA_VIDEO_BYTES / 1024 / 1024} MB).` }, { status: 413 });

/**
 * POST /api/v1/section-panoramas/:sectionId — add a new 360° point to the section (a section with a wide
 * floor area can have several, each its own camera position). Body: the raw video file; headers: Content-Type
 * (video/*), X-Filename, X-Width, X-Height (the frame size, measured client-side before upload).
 */
export async function POST(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknown();
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("video/")) return Response.json({ error: "Upload a video file (mp4, webm or mov)." }, { status: 415 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_PANORAMA_VIDEO_BYTES) return tooLarge();
  if (!req.body) return Response.json({ error: "Request body is empty." }, { status: 400 });

  const width = Number(req.headers.get("x-width") ?? 0);
  const height = Number(req.headers.get("x-height") ?? 0);
  // No 2:1 check: the viewer wraps the whole frame around the sphere, so a squeezed equirectangular video
  // (e.g. a 16:9 export) still maps correctly, just at a lower sharpness.
  if (!width || !height) return Response.json({ error: "Missing video dimensions." }, { status: 400 });

  let filename = "panorama";
  try {
    filename = decodeURIComponent(req.headers.get("x-filename") ?? "") || filename;
  } catch {
    // keep the default name
  }

  const existing = await listPanoramaFiles(sectionId);
  const order = existing.length;
  const pointId = crypto.randomUUID();
  const upload = await openUpload(filename.slice(0, 200), sectionId, pointId, order, contentType, width, height);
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
    console.error(`POST /api/v1/section-panoramas/${sectionId} failed`, err);
    return Response.json({ error: "Could not save the video." }, { status: 500 });
  }
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}
