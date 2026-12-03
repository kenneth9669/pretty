"use client";

import Link from "next/link";
import type { CapturedPhoto, SessionPhase } from "@/types/photo-booth";

export interface PhotoThumbnailsProps {
  slots: (CapturedPhoto | null)[];
  phase: SessionPhase;
  targetSlotIndex: number;
  retakeSlotIndex: number | null;
  isCameraReady: boolean;
  onRetakePhoto: (slotIndex: number) => void;
}

export function PhotoThumbnails({
  slots,
  phase,
  targetSlotIndex,
  retakeSlotIndex,
  isCameraReady,
  onRetakePhoto,
}: PhotoThumbnailsProps) {
  const capturedCount = slots.filter(Boolean).length;
  const isTimerRunning =
    phase === "countdown" || phase === "interval" || phase === "capturing";
  const canTriggerRetake =
    isCameraReady &&
    !isTimerRunning &&
    (phase === "completed" || phase === "manual_active" || phase === "paused");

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
          <Link
            href="/export"
            className="rounded-full border border-[#29252d] bg-[#c9e8c5] px-3 py-1 text-[11px] font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d] transition hover:-translate-y-0.5"
          >
            Export →
          </Link>
        ) : null}
      </div>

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
                <div className="mt-2 flex items-center justify-between gap-1 px-0.5">
                  <span className="text-[11px] tabular-nums text-[#29252d]/65">
                    {photo.width}×{photo.height}
                  </span>
                  <button
                    type="button"
                    disabled={!canTriggerRetake}
                    onClick={() => onRetakePhoto(index)}
                    aria-label={`Retake photo ${index + 1}`}
                    className="min-h-8 rounded-full border border-[#29252d]/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#29252d]/85 transition hover:bg-[#fff2e8] disabled:cursor-not-allowed disabled:opacity-45"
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
