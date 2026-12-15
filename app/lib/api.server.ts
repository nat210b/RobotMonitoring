import "server-only";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { GridFSBucketWriteStream, GridFSFile } from "mongodb";
import { ROOM_SECTIONS } from "@/app/component/room/floorPlan";

/** Pieces every route handler needs, so the routes only say what is specific to them. */

const SECTION_IDS = new Set<string>(ROOM_SECTIONS.map((s) => s.id));

export const isKnownSection = (sectionId: string) => SECTION_IDS.has(sectionId);

const MB = 1024 * 1024;

/**
 * Body of a `GET /api/v1/<list>` route: runs `load`, answers with its JSON, and turns a failure into a 500
 * with `errorMessage` (the details go to the log, not to the client). `noStore` stops browsers caching it.
 */
export async function listResponse(route: string, errorMessage: string, load: () => Promise<Record<string, unknown>>, noStore = false) {
  try {
    return Response.json(await load(), noStore ? { headers: { "Cache-Control": "no-store" } } : undefined);
  } catch (err) {
    console.error(`${route} failed`, err);
    return Response.json({ error: errorMessage }, { status: 500 });
  }
}

/** The upload's MIME type without parameters (`video/mp4; codecs=...` -> `video/mp4`), lower-case. */
export const readContentType = (req: Request) => (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();

/** The URL-encoded `X-Filename` header, decoded and capped; `fallback` when it is missing or malformed. */
export function readFilename(req: Request, fallback: string): string {
  let filename = fallback;
  try {
    filename = decodeURIComponent(req.headers.get("x-filename") ?? "") || fallback;
  } catch {
    // keep the fallback
  }
  return filename.slice(0, 200);
}

/** A positive whole number from a header (`X-Width` ...), or 0 when it is missing or not a number. */
export function readDimension(req: Request, name: string): number {
  const n = Number(req.headers.get(name) ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

const tooLarge = (noun: string, maxBytes: number) => Response.json({ error: `${noun} is too large (max ${maxBytes / MB} MB).` }, { status: 413 });

/** The error response for an upload that is empty or already announces (Content-Length) that it is too big; null if it can be read. */
export function rejectBadUpload(req: Request, noun: string, maxBytes: number): Response | null {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return tooLarge(noun, maxBytes);
  if (!req.body) return Response.json({ error: "Request body is empty." }, { status: 400 });
  return null;
}

/**
 * Streams the request body into a GridFS upload, stopping at `maxBytes` even when Content-Length lied.
 * Returns the error response to send (413 too large, 500 otherwise, after aborting the upload), or null when saved.
 */
export async function pipeUpload(req: Request, upload: GridFSBucketWriteStream, opts: { noun: string; maxBytes: number; route: string; failMessage: string }): Promise<Response | null> {
  let received = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      cb(received > opts.maxBytes ? new Error("too large") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]), limit, upload);
    return null;
  } catch (err) {
    await upload.abort().catch(() => {});
    if (err instanceof Error && err.message === "too large") return tooLarge(opts.noun, opts.maxBytes);
    console.error(`${opts.route} failed`, err);
    return Response.json({ error: opts.failMessage }, { status: 500 });
  }
}

/** Streams a stored file, honouring an HTTP `Range` header so a video can seek. */
export async function rangeResponse(req: Request, file: GridFSFile, open: (file: GridFSFile, start: number, endExclusive: number) => Promise<Readable>, fallbackType: string) {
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
  const stream = await open(file, start, end + 1);
  const headers: Record<string, string> = {
    "Content-Type": file.metadata?.contentType ?? fallbackType,
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Cache-Control": "private, no-cache",
  };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(Readable.toWeb(stream) as ReadableStream, { status, headers });
}
