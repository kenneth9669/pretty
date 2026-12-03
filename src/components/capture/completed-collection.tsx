"use client";

import Link from "next/link";
import { useState } from "react";
import {
  downloadCurrentPhotoStrip,
  downloadSingleCapturedPhoto,
} from "@/lib/export/instant-download";
import type { CapturedPhoto } from "@/types/photo-booth";

export interface CompletedCollectionProps {
  slots: (CapturedPhoto | null)[];
  resolvedSlotPhotos?: readonly (CapturedPhoto | null)[];
  isCameraReady: boolean;
  onRetakePhoto: (slotIndex: number) => void;
  onRestartSession: () => void;
  onResetSession: () => void;
}

export function CompletedCollection({
  slots,
  resolvedSlotPhotos,
  isCameraReady,
  onRetakePhoto,
  onRestartSession,
  onResetSession,
}: CompletedCollectionProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const photos = slots
    .map((photo, index) => ({ photo, index }))
    .filter(
      (entry): entry is { photo: CapturedPhoto; index: number } =>
        entry.photo !== null
    );

  if (photos.length === 0) {
    return null;
  }

  const handleDownloadStrip = async () => {
    setDownloadingKey("strip");
    setDownloadError(null);
    setDownloadStatus(null);
    try {
      const targetSlots = resolvedSlotPhotos ?? slots;
      const res = await downloadCurrentPhotoStrip(targetSlots);
      setDownloadStatus(
        res.method === "open"
          ? `Opened ${res.filename} in a new tab — save it from your browser.`
          : `Downloaded ${res.filename}`
      );
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Unable to download photo strip."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadShot = async (photo: CapturedPhoto, index: number) => {
    setDownloadingKey(`shot-${index}`);
    setDownloadError(null);
    setDownloadStatus(null);
    try {
      const res = await downloadSingleCapturedPhoto(photo, index + 1);
      setDownloadStatus(`Downloaded ${res.filename}`);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : "Unable to download photo."
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <section
      aria-label="Completed photo collection"
      className="pretty-studio-card rounded-[2rem] p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#29252d]/12 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#29252d]/65">
            Session Complete ✦
          </p>
          <h2 className="mt-1 font-serif text-2xl font-bold text-[#29252d] sm:text-3xl">
            Your PRETTY Collection
          </h2>
          <p className="mt-1 text-xs text-[#29252d]/70">
            Download your photo strip or individual shots right away, or open
            the Studio Editor to customize.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={downloadingKey !== null}
            onClick={() => void handleDownloadStrip()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] border-[#29252d] bg-[#c9e8c5] px-5 py-2.5 text-xs font-bold text-[#29252d] shadow-[2px_2px_0_#29252d] transition hover:-translate-y-0.5 disabled:opacity-50"
          >
            <span>
              {downloadingKey === "strip"
                ? "Preparing Strip…"
                : "↓ Download Photo Strip"}
            </span>
          </button>

          <Link
            href="/editor"
            className="pretty-btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-full px-6 py-2.5 text-xs font-bold tracking-wide transition"
          >
            <span>Open Studio Editor</span>
            <span aria-hidden="true">→</span>
          </Link>

          <button
            type="button"
            disabled={!isCameraReady}
            onClick={onRestartSession}
            className="min-h-10 rounded-full border border-[#29252d]/25 bg-white px-4 py-2 text-xs font-semibold text-[#29252d] transition hover:bg-[#fff2e8] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Retake All
          </button>

          <button
            type="button"
            onClick={onResetSession}
            className="min-h-10 rounded-full border border-[#29252d]/20 bg-white/80 px-4 py-2 text-xs font-medium text-[#29252d]/80 transition hover:bg-[#fff2e8]"
          >
            New Session
          </button>
        </div>
      </div>

      {downloadError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e5a1b3] bg-[#fff1f4] px-4 py-2.5 text-xs font-medium text-[#8f3850]"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => void handleDownloadStrip()}
            className="rounded-full border border-[#8f3850]/30 bg-white px-3 py-1 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      ) : downloadStatus ? (
        <p className="mt-4 rounded-2xl border border-[#29252d]/15 bg-[#c9e8c5]/50 px-4 py-2 text-xs font-semibold text-[#29252d]">
          {downloadStatus}
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {photos.map(({ photo, index }) => (
          <figure
            key={photo.id}
            className="flex flex-col rounded-2xl border-[1.5px] border-[#29252d]/20 bg-white p-3 shadow-[2px_2px_0_rgba(41,37,45,0.1)]"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#fff2e8]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.objectUrl}
                alt={`Completed shot ${index + 1}`}
                className="h-full w-full object-cover"
              />
              <span className="absolute left-2.5 top-2.5 rounded-full border border-[#29252d]/20 bg-white/95 px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#29252d] shadow-2xs">
                Shot {index + 1}
              </span>
            </div>

            <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={downloadingKey !== null}
                onClick={() => void handleDownloadShot(photo, index)}
                aria-label={`Download shot ${index + 1}`}
                className="min-h-9 flex-1 rounded-full border border-[#29252d] bg-[#b9d8ff]/70 px-3 py-1.5 text-xs font-bold text-[#29252d] transition hover:bg-[#b9d8ff] disabled:opacity-50"
              >
                {downloadingKey === `shot-${index}` ? "Saving…" : "↓ Download"}
              </button>

              <button
                type="button"
                disabled={!isCameraReady}
                onClick={() => onRetakePhoto(index)}
                aria-label={`Retake shot ${index + 1}`}
                className="min-h-9 rounded-full border border-[#29252d]/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#29252d] transition hover:bg-[#fff2e8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Retake #{index + 1}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
