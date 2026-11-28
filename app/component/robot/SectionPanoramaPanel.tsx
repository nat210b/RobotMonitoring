"use client";

import { useRef, useState } from "react";
import { Eye, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, Modal } from "../ui";
import { MAX_PANORAMA_VIDEO_BYTES, PANORAMA_VIDEO_ACCEPT, pointLabel, sectionPanoramaSrc, type SectionPanorama } from "@/app/lib/sectionPanoramas";

export interface SectionPanoramaPanelProps {
  /** Section the points belong to. */
  sectionId: string;
  /** The section's uploaded 360° points, in order (#1 first). A wide section can have several. */
  points: SectionPanorama[];
  /** Called after an add / replace / remove with the section's full, updated point list. */
  onChange: (points: SectionPanorama[]) => void;
  /** Opens the full 360° viewer, starting at the given point (or the section's first when omitted). */
  onView: (pointId?: string) => void;
  /** Presentation: points can be viewed, but not added, replaced or removed. */
  readOnly?: boolean;
}

const endpoint = (sectionId: string, pointId?: string) => `/api/v1/section-panoramas/${encodeURIComponent(sectionId)}${pointId ? `/${encodeURIComponent(pointId)}` : ""}`;

/** Measures a video's frame size before it's uploaded (sent as X-Width / X-Height headers). */
function readVideoSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve({ width: video.videoWidth, height: video.videoHeight });
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the video."));
    };
    video.src = url;
  });
}

/** The 360° equirectangular video(s) of a room section, filmed while its machines run: one point normally,
 * several for a wide section that needs more than one camera position. Add / replace / remove per point. */
export function SectionPanoramaPanel({ sectionId, points, onChange, onView, readOnly }: SectionPanoramaPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  // Point being replaced, "new" while adding one, null when idle.
  const [target, setTarget] = useState<string | "new" | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // 0–100 while uploading
  const [error, setError] = useState<string | null>(null);
  // Point pending a remove confirmation, with its label for the dialog; null when no dialog is open.
  const [confirmRemove, setConfirmRemove] = useState<{ pointId: string; label: string } | null>(null);
  const busy = progress !== null;

  const pickFile = (forPointId: string | "new") => {
    setTarget(forPointId);
    input.current?.click();
  };

  const upload = async (file: File) => {
    const replacing = target !== "new" ? target : null;
    setError(null);
    if (!file.type.startsWith("video/")) return setError("Choose a video file (mp4, webm or mov).");
    if (file.size > MAX_PANORAMA_VIDEO_BYTES) return setError(`Video is too large (max ${MAX_PANORAMA_VIDEO_BYTES / 1024 / 1024} MB).`);
    let width: number;
    let height: number;
    try {
      ({ width, height } = await readVideoSize(file));
    } catch {
      return setError("Could not read the video. Try mp4 (H.264).");
    }
    setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open(replacing ? "PUT" : "POST", endpoint(sectionId, replacing ?? undefined));
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-Width", String(width));
    xhr.setRequestHeader("X-Height", String(height));
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => {
      setProgress(null);
      setError("Could not reach the server. Check your connection and try again.");
    };
    xhr.onload = () => {
      setProgress(null);
      let data: { panorama?: SectionPanorama; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // not JSON: fall through to the generic message
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.panorama) {
        const saved = data.panorama;
        onChange(replacing ? points.map((p) => (p.pointId === saved.pointId ? saved : p)) : [...points, saved]);
      } else {
        setError(data.error ?? `Upload failed (${xhr.status}).`);
      }
    };
    xhr.send(file);
  };

  const remove = async (pointId: string) => {
    setError(null);
    setTarget(pointId);
    setProgress(0);
    try {
      const res = await fetch(endpoint(sectionId, pointId), { method: "DELETE" });
      if (!res.ok) throw new Error();
      onChange(points.filter((p) => p.pointId !== pointId));
    } catch {
      setError("Could not remove the video.");
    } finally {
      setProgress(null);
      setTarget(null);
      setConfirmRemove(null);
    }
  };

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">360° view</h3>
        <span className="flex shrink-0 items-center gap-1">
          {points.length > 0 && (
            <Button variant="ghost" size="sm" className="px-2" onClick={() => onView()} aria-label="View 360°" title="View 360°">
              <Eye size={14} aria-hidden />
            </Button>
          )}
          {!readOnly && (
            <Button variant="ghost" size="sm" className="px-2" onClick={() => pickFile("new")} disabled={busy} aria-label="Add 360° video" title="Add 360° video">
              {busy && target === "new" ? `${progress}%` : <Plus size={14} aria-hidden />}
            </Button>
          )}
        </span>
      </div>
      {points.length === 0 ? (
        <p className="border border-dashed border-border p-4 text-sm text-muted">No 360° video uploaded for this section yet.</p>
      ) : readOnly ? (
        // Presentation: a wide section's extra points are for authoring only, not for picking a start point here;
        // 360° view always opens on the first point (navigation between points then happens via in-video hotspots).
        <button type="button" onClick={() => onView()} className="block w-full cursor-pointer" aria-label="View 360°">
          <video
            key={points[0].updatedAt}
            src={sectionPanoramaSrc(points[0])}
            autoPlay
            muted
            loop
            playsInline
            aria-hidden
            className="pointer-events-none aspect-[2/1] w-full rounded-control border border-line object-cover transition-opacity hover:opacity-80"
          />
        </button>
      ) : (
        <ul className="flex max-h-32 flex-col gap-2 overflow-y-auto pr-1">
          {points.map((p, i) => (
            <li key={p.pointId} className="flex items-center gap-2">
              <button type="button" onClick={() => onView(p.pointId)} className="shrink-0 cursor-pointer transition-opacity hover:opacity-80" aria-label={`View ${pointLabel(i)} in 360°`}>
                {/* A still frame (#t) rather than autoplay: several videos of up to 300 MB each would all stream at once. */}
                <video
                  key={p.updatedAt}
                  src={`${sectionPanoramaSrc(p)}#t=0.5`}
                  preload="metadata"
                  muted
                  playsInline
                  aria-hidden
                  className="pointer-events-none aspect-[2/1] w-24 rounded-control border border-line object-cover"
                />
              </button>
              <span className="min-w-0 flex-1 truncate text-sm">{pointLabel(i)}</span>
              <span className="flex shrink-0 gap-1">
                <Button variant="secondary" size="sm" className="px-2" onClick={() => pickFile(p.pointId)} disabled={busy} aria-label={`Replace ${pointLabel(i)}`}>
                  {busy && target === p.pointId ? `${progress}%` : <RefreshCw size={14} aria-hidden />}
                </Button>
                <Button variant="danger" size="sm" className="px-2" onClick={() => setConfirmRemove({ pointId: p.pointId, label: pointLabel(i) })} disabled={busy} aria-label={`Remove ${pointLabel(i)}`}>
                  <Trash2 size={14} aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <input
          ref={input}
          type="file"
          accept={PANORAMA_VIDEO_ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // allow choosing the same file again
            if (file) upload(file);
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Modal
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        title="Remove 360°?"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="danger" onClick={() => setConfirmRemove(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="secondary" loading={busy} onClick={() => confirmRemove && remove(confirmRemove.pointId)}>
              Remove
            </Button>
          </div>
        }
      >
        <p className="text-sm">Remove {confirmRemove?.label} from this section.</p>
      </Modal>
    </section>
  );
}
