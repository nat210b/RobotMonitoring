"use client";

import { useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Button, ZoomModal } from "../ui";
import { MAX_VIDEO_BYTES, VIDEO_ACCEPT, machineVideoSrc, type MachineVideo } from "@/app/lib/machineVideos";
import { RobotVideo } from "./RobotVideo";

export interface MachineVideoPanelProps {
  /** Machine type the video is shared by. */
  type: string;
  /** Human-readable section name for the enlarged preview title. */
  sectionLabel?: string;
  /** The type's uploaded video, if any. */
  video?: MachineVideo;
  /** Called after an upload or removal: the new video, or null when removed. */
  onChange: (video: MachineVideo | null) => void;
  /** Presentation: just play the video, no upload / replace / remove. */
  readOnly?: boolean;
}

const endpoint = (type: string) => `/api/v1/machine-videos/${encodeURIComponent(type)}`;

/** Plays the video shared by every machine of this type, with enlarge preview, upload / replace / remove. */
export function MachineVideoPanel({ type, sectionLabel, video, onChange, readOnly }: MachineVideoPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState<number | null>(null); // 0–100 while uploading
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const busy = progress !== null;

  const upload = (file: File) => {
    setError(null);
    if (!file.type.startsWith("video/")) return setError("Choose a video file (mp4, webm, ogg or mov).");
    if (file.size > MAX_VIDEO_BYTES) return setError(`Video is too large (max ${MAX_VIDEO_BYTES / 1024 / 1024} MB).`);
    setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", endpoint(type));
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => {
      setProgress(null);
      setError("Could not reach the server. Check your connection and try again.");
    };
    xhr.onload = () => {
      setProgress(null);
      let data: { video?: MachineVideo; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // not JSON: fall through to the generic message
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.video) onChange(data.video);
      else setError(data.error ?? `Upload failed (${xhr.status}).`);
    };
    xhr.send(file);
  };

  const remove = async () => {
    setError(null);
    setProgress(0);
    try {
      const res = await fetch(endpoint(type), { method: "DELETE" });
      if (!res.ok) throw new Error();
      setPreviewOpen(false);
      onChange(null);
    } catch {
      setError("Could not remove the video.");
    } finally {
      setProgress(null);
    }
  };

  const title = sectionLabel ?? type;

  return (
    <section className="flex flex-col gap-2">
      {video ? (
        <div ref={videoBoxRef} className="relative">
          <RobotVideo key={video.updatedAt} url={machineVideoSrc(video)} title={`${title} working`} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPreviewOpen(true)}
            aria-label={`Enlarge ${title} video`}
            title="Enlarge video"
            className="absolute top-2 right-2 z-10 px-2 opacity-85 hover:opacity-100"
          >
            <Maximize2 size={14} aria-hidden />
          </Button>
        </div>
      ) : readOnly ? (
        <p className="border border-dashed border-border p-4 text-sm text-muted">No video uploaded </p>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="border border-dashed border-border p-4 text-sm text-muted hover:border-brand hover:text-foreground disabled:pointer-events-none"
        >
          {busy ? `Uploading ${progress}%` : "No video uploaded. Click to upload."}
        </button>
      )}
      {!readOnly && (
        <>
          <input
            ref={input}
            type="file"
            accept={VIDEO_ACCEPT}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // allow choosing the same file again
              if (file) upload(file);
            }}
          />
          {video && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={busy}>
                {busy ? `Uploading ${progress}%` : "Replace video"}
              </Button>
              <Button variant="ghost" size="sm" onClick={remove} disabled={busy}>
                Remove
              </Button>
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {video && (
        <ZoomModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          originRef={videoBoxRef}
          title={title}
        >
          <RobotVideo
            key={`${video.updatedAt}-enlarged`}
            url={machineVideoSrc(video)}
            title={`${title} working`}
            className="w-[min(85vw,calc(70dvh*16/9))] md:w-[min(60vw,calc(40dvh*16/9))]"
          />
        </ZoomModal>
      )}
    </section>
  );
}
