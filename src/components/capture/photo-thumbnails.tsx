"use client";

import { useState } from "react";
import {
  downloadCurrentPhotoStrip,
  downloadSingleCapturedPhoto,
} from "@/lib/export/instant-download";
import type { CapturedPhoto, SessionPhase } from "@/types/photo-booth";

export interface PhotoThumbnailsProps {
  slots: (CapturedPhoto | null)[];
  resolvedSlotPhotos?: readonly (CapturedPhoto | null)[];
  phase: SessionPhase;
  targetSlotIndex: number;
  retakeSlotIndex: number | null;
  isCameraReady: boolean;
  onRetakePhoto: (slotIndex: number) => void;
}

export function PhotoThumbnails({
  slots,
  resolvedSlotPhotos,
  phase,
  targetSlotIndex,
  retakeSlotIndex,
  isCameraReady,
  onRetakePhoto,
}: PhotoThumbnailsProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const capturedCount = slots.filter(Boolean).length;
  const isTimerRunning =
    phase === "countdown" || phase === "interval" || phase === "capturing";
  const canTriggerRetake =
    isCameraReady &&
    !isTimerRunning &&
    (phase === "completed" || phase === "manual_active" || phase === "paused");

  const handleDownloadSingle = async (photo: CapturedPhoto, index: number) => {
    setDownloadingKey(`shot-${index}`);
    setDownloadError(null);
    setDownloadFeedback(null);
    try {
      const res = await downloadSingleCapturedPhoto(photo, index + 1);
      setDownloadFeedback(`Saved ${res.filename}`);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Failed to download photo."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadStrip = async () => {
    if (capturedCount === 0) return;
    setDownloadingKey("strip");
    setDownloadError(null);
    setDownloadFeedback(null);
    try {
      const targetSlots = resolvedSlotPhotos ?? slots;
      const res = await downloadCurrentPhotoStrip(targetSlots);
      setDownloadFeedback(`Saved ${res.filename}`);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Failed to download photo strip."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <section
      aria-label="Captured photo thumbnails"
      className="pretty-studio-card rounded-3xl p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-serif text-lg font-bold text-[#29252d]">
            Session Strip
          </h2>
          <span className="rounded-full border border-[#29252d]/15 bg-[#fff09a]/60 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#29252d]">
            {capturedCount} / {slots.length}
          </span>
        </div>

        {capturedCount > 0 && !isTimerRunning ? (
          <button
            type="button"
            disabled={downloadingKey !== null}
            onClick={() => void handleDownloadStrip()}
            className="rounded-full border border-[#29252d] bg-[#c9e8c5] px-3 py-1 text-[11px] font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d] transition hover:-translate-y-0.5 disabled:opacity-50"
          >
            {downloadingKey === "strip" ? "Exporting…" : "↓ Download Strip"}
          </button>
        ) : null}
      </div>

      {downloadError ? (
        <p
          role="alert"
          className="mb-2.5 rounded-2xl border border-[#e5a1b3] bg-[#fff1f4] px-3 py-1.5 text-[11px] font-medium text-[#8f3850]"
        >
          {downloadError}
        </p>
      ) : downloadFeedback ? (
        <p className="mb-2.5 rounded-2xl border border-[#29252d]/15 bg-[#c9e8c5]/50 px-3 py-1.5 text-[11px] font-semibold text-[#29252d]">
          {downloadFeedback}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
        {slots.map((photo, index) => {
          const isTarget =
            (isTimerRunning || phase === "manual_active" || phase === "paused") &&
            targetSlotIndex === index;
          const isBeingRetaken = retakeSlotIndex === index;

          return (
            <div
              key={index}
              className={`group relative overflow-hidden rounded-2xl border bg-white p-2 transition ${
                isBeingRetaken || isTarget
                  ? "border-[#29252d] ring-2 ring-[#f6b8cc]"
                  : "border-[#29252d]/15"
              }`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#fff2e8]">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo.objectUrl}
                    alt={`Captured photo ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-semibold tabular-nums text-[#29252d]/40">
                    #{index + 1}
                  </div>
                )}

                <span className="absolute left-2 top-2 rounded-full border border-[#29252d]/20 bg-white/95 px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#29252d] shadow-2xs">
                  {index + 1}
                </span>
              </div>

              {photo && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 px-0.5">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownloadSingle(photo, index)}
                    aria-label={`Download photo ${index + 1}`}
                    title={`Download shot ${index + 1} (PNG)`}
                    className="min-h-8 flex-1 rounded-full border border-[#29252d]/25 bg-[#b9d8ff]/55 px-2 py-1 text-[11px] font-bold text-[#29252d] transition hover:bg-[#b9d8ff] disabled:opacity-50"
                  >
                    {downloadingKey === `shot-${index}` ? "…" : "↓ Save"}
                  </button>
                  <button
                    type="button"
                    disabled={!canTriggerRetake}
                    onClick={() => onRetakePhoto(index)}
                    aria-label={`Retake photo ${index + 1}`}
                    className="min-h-8 rounded-full border border-[#29252d]/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#29252d]/80 transition hover:bg-[#fff2e8] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Retake
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
