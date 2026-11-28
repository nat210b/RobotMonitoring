"use client";

import { useRef, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { Button, Modal, Slideshow, SortableList, ZoomModal } from "../ui";
import {
  ALLOWED_SECTION_IMAGE_TYPES,
  MAX_SECTION_IMAGE_BYTES,
  SECTION_IMAGE_ACCEPT,
  SECTION_IMAGE_STEP_MS,
  sectionImageSrc,
  type SectionImage,
} from "@/app/lib/sectionImages";

export interface SectionImagePanelProps {
  /** RoomSection id the images belong to. */
  sectionId: string;
  /** Human-readable section name for alt text and the enlarged preview title. */
  sectionLabel: string;
  /** The section's production step images, in order (#1 first). */
  images: SectionImage[];
  /** Called after an add / replace / move / remove with the section's full, updated list. */
  onChange: (images: SectionImage[]) => void;
  /** Presentation: just play the steps (and allow enlarging them), no upload / replace / reorder / remove. */
  readOnly?: boolean;
}

const endpoint = (sectionId: string, imageId?: string) =>
  `/api/v1/section-images/${encodeURIComponent(sectionId)}${imageId ? `/${encodeURIComponent(imageId)}` : ""}`;

/** Reads an image file's natural pixel dimensions before upload so corrupt files fail early. */
function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the image."));
    };
    img.src = url;
  });
}

/** Uploads one image: as a new last step, or in place of `replaceId`. Rejects with a message to show. */
async function sendImage(file: File, sectionId: string, replaceId: string | undefined, onProgress: (percent: number) => void): Promise<SectionImage> {
  if (!ALLOWED_SECTION_IMAGE_TYPES.has(file.type.toLowerCase())) throw new Error("Choose a PNG, JPEG, WebP, GIF, or AVIF image.");
  if (file.size > MAX_SECTION_IMAGE_BYTES) throw new Error(`Image is too large (max ${MAX_SECTION_IMAGE_BYTES / 1024 / 1024} MB).`);
  const { width, height } = await readImageSize(file).catch(() => {
    throw new Error("Could not read the image. Try PNG, JPEG, or WebP.");
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(replaceId ? "PUT" : "POST", endpoint(sectionId, replaceId));
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    if (width > 0 && height > 0) {
      xhr.setRequestHeader("X-Width", String(width));
      xhr.setRequestHeader("X-Height", String(height));
    }
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Could not reach the server. Check your connection and try again."));
    xhr.onload = () => {
      let data: { image?: SectionImage; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // not JSON: fall through to the generic message
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.image) resolve(data.image);
      else reject(new Error(data.error ?? `Upload failed (${xhr.status}).`));
    };
    xhr.send(file);
  });
}

/**
 * A section's part pictures, one per production step, looping as a jump-cut slideshow (click to enlarge), with
 * add / replace / reorder / remove per step. Pictures keep their true aspect ratio, without cropping.
 */
export function SectionImagePanel({ sectionId, sectionLabel, images, onChange, readOnly }: SectionImagePanelProps) {
  const input = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  // Step being replaced; null while adding.
  const replaceId = useRef<string | null>(null);
  // What the upload button says while files are going up; null when no upload runs.
  const [uploading, setUploading] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Step the enlarged slideshow starts at; null while it is closed.
  const [zoomStart, setZoomStart] = useState<number | null>(null);
  // Kept while the dialog shrinks away, so it doesn't jump back to the first step.
  const [lastZoomStart, setLastZoomStart] = useState(0);
  // Step pending a remove confirmation; null when no dialog is open.
  const [confirmRemove, setConfirmRemove] = useState<{ imageId: string; step: number } | null>(null);
  const busy = uploading !== null || saving;

  const slides = images.map((image, i) => ({ key: image.imageId, src: sectionImageSrc(image), alt: `${sectionLabel} part, step ${i + 1}` }));

  const pickFiles = (replacing: string | null) => {
    if (!input.current) return;
    replaceId.current = replacing;
    input.current.multiple = !replacing;
    input.current.click();
  };

  const upload = async (files: File[]) => {
    const replacing = replaceId.current ?? undefined;
    // Several files become steps in filename order ("UPG-2" before "UPG-10").
    const queue = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    let list = images;
    setError(null);
    for (const [i, file] of queue.entries()) {
      const prefix = queue.length > 1 ? `${i + 1}/${queue.length} · ` : "";
      setUploading(`Uploading ${prefix}0%`);
      try {
        const saved = await sendImage(file, sectionId, replacing, (percent) => setUploading(`Uploading ${prefix}${percent}%`));
        list = replacing ? list.map((image) => (image.imageId === replacing ? saved : image)) : [...list, saved];
        onChange(list);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed.";
        setError(queue.length > 1 ? `${file.name}: ${message}` : message);
        break; // later steps would land out of order
      }
    }
    setUploading(null);
  };

  /** Shows the new step order at once and saves it; the old order comes back if saving fails. */
  const reorder = async (next: SectionImage[]) => {
    const previous = images;
    setError(null);
    setSaving(true);
    onChange(next);
    try {
      const res = await fetch(endpoint(sectionId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageIds: next.map((image) => image.imageId) }),
      });
      const data: { images?: SectionImage[]; error?: string } = await res.json().catch(() => ({}));
      if (!res.ok || !data.images) throw new Error(data.error);
      onChange(data.images);
    } catch (err) {
      onChange(previous);
      setError((err instanceof Error && err.message) || "Could not save the order.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (imageId: string) => {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(endpoint(sectionId, imageId), { method: "DELETE" });
      if (!res.ok) throw new Error();
      onChange(images.filter((image) => image.imageId !== imageId));
    } catch {
      setError("Could not remove the image.");
    } finally {
      setSaving(false);
      setConfirmRemove(null);
    }
  };

  return (
    <section className="flex flex-col gap-2">
      {images.length > 0 ? (
        <div ref={previewRef}>
          <Slideshow
            label={`${sectionLabel} production steps`}
            slides={slides}
            intervalMs={SECTION_IMAGE_STEP_MS}
            onSlideClick={(i) => {
              setLastZoomStart(i);
              setZoomStart(i);
            }}
            slideClickLabel={`Enlarge ${sectionLabel} image`}
            imageClassName="max-h-60 max-w-full"
          />
        </div>
      ) : readOnly ? (
        <p className="border border-dashed border-border p-4 text-sm text-muted">No image uploaded</p>
      ) : (
        <button
          type="button"
          onClick={() => pickFiles(null)}
          disabled={busy}
          className="border border-dashed border-border p-4 text-sm text-muted hover:border-brand hover:text-foreground disabled:pointer-events-none"
        >
          {uploading ?? "No image uploaded. Click to upload the production steps."}
        </button>
      )}
      {!readOnly && (
        <>
          <input
            ref={input}
            type="file"
            accept={SECTION_IMAGE_ACCEPT}
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = ""; // allow choosing the same file again
              if (files.length) upload(files);
            }}
          />
          {images.length > 0 && (
            <>
              <SortableList
                items={images}
                getKey={(image) => image.imageId}
                getLabel={(image, i) => `step ${i + 1}, ${image.filename}`}
                onReorder={reorder}
                disabled={busy}
                className="max-h-32 overflow-y-auto pr-1"
                renderItem={(image, i) => (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={sectionImageSrc(image)} alt="" className="size-8 shrink-0 border border-line object-contain" />
                    <span className="min-w-0 flex-1 truncate text-sm" title={image.filename}>
                      {i + 1}. {image.filename}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Button variant="secondary" size="sm" className="px-2" disabled={busy} onClick={() => pickFiles(image.imageId)} aria-label={`Replace step ${i + 1}`} title="Replace">
                        <RefreshCw size={14} aria-hidden />
                      </Button>
                      <Button variant="danger" size="sm" className="px-2" disabled={busy} onClick={() => setConfirmRemove({ imageId: image.imageId, step: i + 1 })} aria-label={`Remove step ${i + 1}`} title="Remove">
                        <Trash2 size={14} aria-hidden />
                      </Button>
                    </span>
                  </>
                )}
              />
              <Button variant="secondary" size="sm" className="self-start" onClick={() => pickFiles(null)} disabled={busy}>
                {uploading ?? "Add images"}
              </Button>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <ZoomModal open={zoomStart !== null} onClose={() => setZoomStart(null)} originRef={previewRef} title={sectionLabel}>
        <div className="w-[min(60rem,85vw)] md:w-[min(40rem,60vw)]">
          <Slideshow
            label={`${sectionLabel} production steps, enlarged`}
            slides={slides}
            intervalMs={SECTION_IMAGE_STEP_MS}
            initialIndex={lastZoomStart}
            imageClassName="max-h-[55dvh] max-w-full md:max-h-[40dvh]"
          />
        </div>
      </ZoomModal>
      <Modal
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        title="Remove image?"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="secondary" onClick={() => setConfirmRemove(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" loading={saving} onClick={() => confirmRemove && remove(confirmRemove.imageId)}>
              Remove
            </Button>
          </div>
        }
      >
        <p className="text-sm">Remove step {confirmRemove?.step} from this section.</p>
      </Modal>
    </section>
  );
}
