"use client";

import Link from "next/link";
import { CompositionCanvas } from "@/components/layouts/composition-canvas";
import { getLayoutDefinition, getTemplateById } from "@/lib/layout-engine";
import type { FreeformSlotSpec, LayoutCustomization } from "@/types/layout";
import type {
  CapturedPhoto,
  PhotoCount,
  SessionPhase,
} from "@/types/photo-booth";

export interface LiveLayoutPreviewProps {
  customization: LayoutCustomization;
  availablePhotos: readonly CapturedPhoto[];
  resolvedSlotPhotos: readonly (CapturedPhoto | null)[];
  freeformSlots?: readonly FreeformSlotSpec[];
  configuredPhotoCount: PhotoCount;
  phase: SessionPhase;
  onAlignPhotoCount: (slotCount: PhotoCount) => void;
}

export function LiveLayoutPreview({
  customization,
  availablePhotos,
  resolvedSlotPhotos,
  freeformSlots,
  configuredPhotoCount,
  phase,
  onAlignPhotoCount,
}: LiveLayoutPreviewProps) {
  const layoutDef = getLayoutDefinition(customization.layoutId);
  const activeTemplate = customization.activeTemplateId
    ? getTemplateById(customization.activeTemplateId)
    : null;

  const filledSlotCount = resolvedSlotPhotos.reduce(
    (acc, item) => (item !== null ? acc + 1 : acc),
    0
  );

  const isAutoCapturing =
    phase === "countdown" || phase === "interval" || phase === "capturing";

  const showIdleCountMismatch =
    phase === "idle" &&
    availablePhotos.length === 0 &&
    configuredPhotoCount !== layoutDef.slotCount;

  const extraCapturedCount = Math.max(
    0,
    availablePhotos.length - layoutDef.slotCount
  );

  const missingCompletedCount =
    phase === "completed"
      ? Math.max(0, layoutDef.slotCount - availablePhotos.length)
      : 0;

  return (
    <section
      aria-label="Live layout preview"
      className="rounded-[2rem] border border-[#f2d6e0] bg-white/85 p-4 shadow-xl shadow-[#e6c5d2]/30 backdrop-blur-sm sm:p-5"
    >
      {/* Header — strictly minimal during automatic capture */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-serif text-lg text-[#654c55] sm:text-xl">
            Live Layout
          </h2>
          {!isAutoCapturing && (
            <span className="rounded-full bg-[#fdf1f5] px-2.5 py-0.5 text-[11px] font-medium text-[#8b6271]">
              {layoutDef.shortName} ·{" "}
              <span className="capitalize">{customization.orientation}</span>
            </span>
          )}
          {!isAutoCapturing && activeTemplate && (
            <span className="rounded-full bg-[#f8dce6] px-2.5 py-0.5 text-[11px] font-medium text-[#7b4f60]">
              {activeTemplate.accentSymbol} {activeTemplate.name}
            </span>
          )}
        </div>

        <span
          aria-label={`Filled layout slots ${filledSlotCount} of ${layoutDef.slotCount}`}
          className="rounded-full bg-[#fdf1f5] px-3 py-1 text-xs font-semibold tabular-nums text-[#6e505b]"
        >
          {filledSlotCount} / {layoutDef.slotCount}
        </span>
      </div>

      {/* Pre-capture mismatch notice when user's custom photo count differs from layout slots */}
      {!isAutoCapturing && showIdleCountMismatch && (
        <div
          role="status"
          className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#edd0dc] bg-[#fff5f9] px-3.5 py-2.5 text-xs text-[#7b5362]"
        >
          <p className="leading-relaxed">
            {configuredPhotoCount > layoutDef.slotCount ? (
              <>
                Capturing <strong>{configuredPhotoCount}</strong> photos for a{" "}
                <strong>{layoutDef.slotCount}-slot</strong> layout — the first{" "}
                {layoutDef.slotCount} fill this strip and all{" "}
                {configuredPhotoCount} are saved for the editor.
              </>
            ) : (
              <>
                Capturing <strong>{configuredPhotoCount}</strong>{" "}
                {configuredPhotoCount === 1 ? "photo" : "photos"}, while{" "}
                <strong>{layoutDef.name}</strong> has{" "}
                <strong>{layoutDef.slotCount}</strong> slots.
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() =>
              onAlignPhotoCount(layoutDef.slotCount as PhotoCount)
            }
            className="shrink-0 rounded-full bg-[#d994ad] px-3.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#c77d99]"
          >
            Use {layoutDef.slotCount}{" "}
            {layoutDef.slotCount === 1 ? "photo" : "photos"}
          </button>
        </div>
      )}

      {/* Post-capture info when extra outtakes exist or fewer photos were taken */}
      {!isAutoCapturing && extraCapturedCount > 0 && (
        <p className="mb-3 rounded-2xl border border-[#f0d6e1] bg-[#fff7fa] px-3.5 py-2 text-xs leading-relaxed text-[#7f5968]">
          Showing {layoutDef.slotCount} of your {availablePhotos.length}{" "}
          captured photos.{" "}
          {extraCapturedCount === 1
            ? "1 extra photo is"
            : `${extraCapturedCount} extra photos are`}{" "}
          preserved for swapping in the{" "}
          <Link
            href="/editor"
            className="font-semibold text-[#b86785] underline underline-offset-2 hover:text-[#9c516d]"
          >
            Layout Studio
          </Link>
          .
        </p>
      )}

      {!isAutoCapturing && missingCompletedCount > 0 && (
        <p className="mb-3 rounded-2xl border border-[#eab9cb] bg-[#fff2f7] px-3.5 py-2 text-xs leading-relaxed text-[#7f4d60]">
          {layoutDef.name} uses {layoutDef.slotCount} photos and{" "}
          {availablePhotos.length}{" "}
          {availablePhotos.length === 1 ? "was" : "were"} captured —{" "}
          {missingCompletedCount}{" "}
          {missingCompletedCount === 1 ? "slot stays" : "slots stay"} empty
          without duplicating photos.
        </p>
      )}

      {/* Live Canvas Stage */}
      <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-[#f5dfe7] bg-gradient-to-br from-[#fdf4f7] via-[#fffafa] to-[#f9e7ef] p-4 sm:min-h-[340px]">
        <CompositionCanvas
          customization={customization}
          availablePhotos={availablePhotos}
          resolvedSlotPhotos={resolvedSlotPhotos}
          freeformSlots={
            customization.mode === "playground" ? freeformSlots : undefined
          }
          scale={0.5}
          maxHeightClassName="max-h-[52vh] lg:max-h-[58vh]"
        />
      </div>

      {/* Prominent shortcut to Studio Editor when not actively capturing */}
      {!isAutoCapturing && availablePhotos.length > 0 && (
        <div className="mt-4 flex items-center justify-end">
          <Link
            href="/editor"
            className="pretty-btn-primary inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full px-6 py-2.5 text-xs font-bold tracking-wide transition sm:w-auto"
          >
            <span>Edit &amp; Export</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </section>
  );
}
