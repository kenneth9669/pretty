"use client";

import { useEffect, useRef, useState } from "react";
import { renderLiveCameraFrame } from "@/lib/effects/live-camera-renderer";
import {
  CAMERA_EFFECT_DEFINITIONS,
  getCameraEffectDefinition,
  sanitizeEffectIntensity,
} from "@/lib/effects/pixel-effects";
import { FILTER_PRESETS } from "@/lib/photo-edit-engine";
import { EFFECT_INTENSITY_LIMITS, type CameraEffectId } from "@/types/effects";
import type {
  CameraStatus,
  CaptureMode,
  SessionPhase,
} from "@/types/photo-booth";
import type { FilterPresetId } from "@/types/photo-edit";

export interface CameraViewportProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  isVideoReady: boolean;
  isMirrored: boolean;
  errorMessage: string | null;
  phase: SessionPhase;
  captureMode?: CaptureMode;
  remainingSeconds: number;
  capturedCount: number;
  totalCount: number;
  retakeSlotIndex?: number | null;
  isFlashing: boolean;
  filterPreset?: FilterPresetId;
  effectId?: CameraEffectId;
  effectIntensity?: number;
  onSelectFilterPreset?: (presetId: FilterPresetId) => void;
  onSelectEffect?: (effectId: CameraEffectId) => void;
  onChangeEffectIntensity?: (intensity: number) => void;
  onOpenAllFiltersAndFx?: () => void;
  onStartSession?: () => void;
  onCaptureManualPhoto?: () => void;
  onPauseSession?: () => void;
  onResumeSession?: () => void;
  onRetryCamera: () => void;
  onVideoLoaded: () => void;
}

export function CameraViewport({
  videoRef,
  status,
  isVideoReady,
  isMirrored,
  errorMessage,
  phase,
  captureMode = "automatic",
  remainingSeconds,
  capturedCount,
  totalCount,
  retakeSlotIndex = null,
  isFlashing,
  filterPreset = "natural",
  effectId = "none",
  effectIntensity = 65,
  onSelectFilterPreset,
  onSelectEffect,
  onChangeEffectIntensity,
  onOpenAllFiltersAndFx,
  onStartSession,
  onCaptureManualPhoto,
  onPauseSession,
  onResumeSession,
  onRetryCamera,
  onVideoLoaded,
}: CameraViewportProps) {
  const showVideo = status === "ready" && isVideoReady;
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);

  const effectiveFilterPreset: FilterPresetId = isComparingOriginal
    ? "natural"
    : filterPreset;
  const effectiveEffectId: CameraEffectId = isComparingOriginal
    ? "none"
    : effectId;
  const hasLiveFx =
    effectiveFilterPreset !== "natural" || effectiveEffectId !== "none";

  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mirrorBufferRef = useRef<HTMLCanvasElement | null>(null);
  const trailBufferRef = useRef<HTMLCanvasElement | null>(null);
  const filterStripRef = useRef<HTMLDivElement | null>(null);
  const filterButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const effectStripRef = useRef<HTMLDivElement | null>(null);
  const effectButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Keep selected filter centered/visible inside the horizontal carousel
  useEffect(() => {
    const btn = filterButtonRefs.current[filterPreset];
    if (btn && typeof btn.scrollIntoView === "function") {
      btn.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [filterPreset]);

  // Keep selected live FX centered/visible inside the horizontal FX carousel
  useEffect(() => {
    const btn = effectButtonRefs.current[effectId];
    if (btn && typeof btn.scrollIntoView === "function") {
      btn.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [effectId]);

  useEffect(() => {
    if (!showVideo || !hasLiveFx) {
      trailBufferRef.current = null;
      return;
    }

    let rafId = 0;
    let lastDrawTime = 0;
    let active = true;

    const tick = (now: number) => {
      if (!active) return;
      if (now - lastDrawTime >= 32) {
        lastDrawTime = now;
        const videoEl = videoRef.current;
        const canvasEl = fxCanvasRef.current;
        if (videoEl && canvasEl) {
          const result = renderLiveCameraFrame({
            video: videoEl,
            canvas: canvasEl,
            isMirrored,
            filterPreset: effectiveFilterPreset,
            effectId: effectiveEffectId,
            effectIntensity,
            mirrorBuffer: mirrorBufferRef.current,
            trailBuffer: trailBufferRef.current,
          });
          mirrorBufferRef.current = result.mirrorBuffer;
          trailBufferRef.current = result.trailBuffer;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      trailBufferRef.current = null;
    };
  }, [
    showVideo,
    hasLiveFx,
    videoRef,
    isMirrored,
    effectiveFilterPreset,
    effectiveEffectId,
    effectIntensity,
  ]);

  const isAutoRunning =
    phase === "countdown" || phase === "interval" || phase === "capturing";
  const isSessionActive =
    isAutoRunning || phase === "paused" || phase === "manual_active";
  const activeEffectDef = getCameraEffectDefinition(effectId);
  const safeIntensity = sanitizeEffectIntensity(effectIntensity);
  const nextShotNumber =
    retakeSlotIndex !== null
      ? retakeSlotIndex + 1
      : Math.min(capturedCount + 1, totalCount);

  return (
    <div className="relative w-full overflow-hidden rounded-[1.5rem] border-2 border-[#29252d] bg-white shadow-[5px_5px_0_rgba(41,37,45,0.18)] sm:rounded-[2rem]">
      <div className="relative h-[clamp(440px,65dvh,660px)] w-full bg-[#f4dfe8] sm:h-[clamp(540px,66dvh,760px)] lg:h-[clamp(480px,70dvh,840px)]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={onVideoLoaded}
          onLoadedData={onVideoLoaded}
          onCanPlay={onVideoLoaded}
          className={`block h-full w-full object-cover transition-opacity duration-300 ${
            isMirrored ? "-scale-x-100" : ""
          } ${showVideo && !hasLiveFx ? "opacity-100" : "opacity-0"}`}
        />

        {showVideo && hasLiveFx ? (
          <canvas
            ref={fxCanvasRef}
            aria-label="Live camera preview with active filter and effect"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : null}

        {/* Shutter flash feedback */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-150 ${
            isFlashing ? "opacity-85" : "opacity-0"
          }`}
        />

        {/* Before/After Comparison Badge while holding */}
        {showVideo && isComparingOriginal ? (
          <div className="pointer-events-none absolute left-4 top-4 z-10">
            <span className="rounded-full bg-[#2a1920]/70 px-3 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur-xs">
              Original Preview
            </span>
          </div>
        ) : null}

        {/* Progress indicator during active capture or when photos exist */}
        {showVideo && (isSessionActive || capturedCount > 0) && (
          <div className="pointer-events-none absolute right-4 top-4 z-10 flex items-center gap-2">
            {phase === "paused" && (
              <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold tracking-wide text-[#8c5f70] shadow-sm backdrop-blur-sm">
                Paused
              </span>
            )}
            <span
              aria-label={`Capture progress ${capturedCount} of ${totalCount}`}
              className="rounded-full bg-[#654c55]/75 px-3.5 py-1 text-xs font-semibold tabular-nums tracking-wider text-white shadow-sm backdrop-blur-xs"
            >
              {retakeSlotIndex !== null
                ? `Retake ${retakeSlotIndex + 1} / ${totalCount}`
                : `${capturedCount} / ${totalCount}`}
            </span>
          </div>
        )}

        {/* Lightweight translucent numeric countdown (12% opacity so face stays clearly visible) */}
        {showVideo && phase === "countdown" && remainingSeconds > 0 && (
          <div
            role="timer"
            aria-live="assertive"
            aria-atomic="true"
            className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
          >
            <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/25 bg-[#2a1920]/12 backdrop-blur-[2px] sm:h-32 sm:w-32">
              <span className="font-serif text-6xl font-bold tabular-nums text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] sm:text-7xl">
                {remainingSeconds}
              </span>
            </div>
          </div>
        )}

        {/* Integrated In-Frame Primary Capture Button (bottom center) */}
        {showVideo && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-center justify-center gap-2.5 px-4">
            {phase === "idle" && captureMode === "automatic" && onStartSession ? (
              <button
                type="button"
                onClick={onStartSession}
                aria-label="Start automatic capture"
                className="pointer-events-auto inline-flex min-h-12 items-center gap-2.5 rounded-full border-2 border-white/90 bg-[#d994ad]/95 px-6 py-2.5 text-sm font-semibold text-white shadow-xl backdrop-blur-xs transition hover:scale-[1.02] hover:bg-[#c77d99]"
              >
                <span
                  aria-hidden="true"
                  className="h-4 w-4 rounded-full border-2 border-white bg-white/40"
                />
                <span>Start Auto ({totalCount})</span>
              </button>
            ) : null}

            {(phase === "idle" && captureMode === "manual") ||
            phase === "manual_active" ? (
              onCaptureManualPhoto ? (
                <button
                  type="button"
                  onClick={onCaptureManualPhoto}
                  aria-label="Capture photo"
                  className="pointer-events-auto inline-flex min-h-12 items-center gap-2.5 rounded-full border-2 border-white/90 bg-[#d994ad]/95 px-6 py-2.5 text-sm font-semibold text-white shadow-xl backdrop-blur-xs transition hover:scale-[1.02] hover:bg-[#c77d99]"
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 rounded-full border-2 border-white bg-white/50"
                  />
                  <span>
                    {retakeSlotIndex !== null
                      ? `Retake Shot ${nextShotNumber}`
                      : `Capture (${nextShotNumber}/${totalCount})`}
                  </span>
                </button>
              ) : null
            ) : null}

            {isAutoRunning && onPauseSession ? (
              <button
                type="button"
                disabled={phase === "capturing"}
                onClick={onPauseSession}
                className="pointer-events-auto min-h-10 rounded-full border border-white/75 bg-[#2a1920]/35 px-5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-[#2a1920]/55 disabled:opacity-45"
              >
                Pause
              </button>
            ) : null}

            {phase === "paused" && onResumeSession ? (
              <button
                type="button"
                onClick={onResumeSession}
                className="pointer-events-auto min-h-11 rounded-full border-2 border-white/90 bg-[#d994ad]/95 px-6 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-xs transition hover:bg-[#c77d99]"
              >
                Resume Capture
              </button>
            ) : null}
          </div>
        )}

        {/* Camera loading / requesting state */}
        {(status === "requesting" || (status === "ready" && !isVideoReady)) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#fdf3f7]/95 p-6 text-center">
            <div
              aria-hidden="true"
              className="h-11 w-11 animate-spin rounded-full border-3 border-[#edd0dc] border-t-[#d994ad]"
            />
            <p className="font-serif text-xl text-[#654c55]">
              Preparing camera
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-[#987b85]">
              Please allow camera access if prompted by your browser.
            </p>
          </div>
        )}

        {/* Idle camera prompt */}
        {status === "idle" && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#fdf3f7]/95 p-6 text-center">
            <p className="font-serif text-2xl text-[#654c55]">Camera paused</p>
            <button
              type="button"
              onClick={onRetryCamera}
              className="rounded-full bg-[#d994ad] px-7 py-3 text-xs font-medium tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:bg-[#c77d99]"
            >
              Enable camera
            </button>
          </div>
        )}

        {/* Permission denied state */}
        {status === "denied" && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#fdf3f7]/95 p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f8dce6] text-lg text-[#b76e89]">
              !
            </div>
            <h2 className="font-serif text-2xl text-[#654c55]">
              Camera access denied
            </h2>
            <p className="max-w-sm text-xs leading-relaxed text-[#8c6c77]">
              {errorMessage ??
                "PRETTY needs permission to use your camera. Enable camera access in your browser's site settings, then try again."}
            </p>
            <button
              type="button"
              onClick={onRetryCamera}
              className="mt-2 rounded-full bg-[#d994ad] px-7 py-3 text-xs font-medium tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:bg-[#c77d99]"
            >
              Try again
            </button>
          </div>
        )}

        {/* Unavailable camera state */}
        {status === "unavailable" && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#fdf3f7]/95 p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f8dce6] text-lg text-[#b76e89]">
              ×
            </div>
            <h2 className="font-serif text-2xl text-[#654c55]">
              Camera unavailable
            </h2>
            <p className="max-w-sm text-xs leading-relaxed text-[#8c6c77]">
              {errorMessage ??
                "No compatible camera was found on this device. Connect a camera and try again."}
            </p>
            <button
              type="button"
              onClick={onRetryCamera}
              className="mt-2 rounded-full bg-[#d994ad] px-7 py-3 text-xs font-medium tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:bg-[#c77d99]"
            >
              Check again
            </button>
          </div>
        )}

        {/* Generic camera error state */}
        {status === "error" && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#fdf3f7]/95 p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f8dce6] text-lg text-[#b76e89]">
              !
            </div>
            <h2 className="font-serif text-2xl text-[#654c55]">
              Camera unavailable right now
            </h2>
            <p className="max-w-sm text-xs leading-relaxed text-[#8c6c77]">
              {errorMessage ??
                "Something prevented the camera from starting. Close other apps using the camera and retry."}
            </p>
            <button
              type="button"
              onClick={onRetryCamera}
              className="mt-2 rounded-full bg-[#d994ad] px-7 py-3 text-xs font-medium tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:bg-[#c77d99]"
            >
              Retry camera
            </button>
          </div>
        )}
      </div>

      {/* Attached Full Filter Carousel & Real-Time FX Strip (hidden during automatic capture) */}
      {!isAutoRunning && onSelectFilterPreset && onSelectEffect ? (
        <div
          aria-label="Live camera filter and effect bar"
          className="space-y-2 border-t border-[#f2dce5] bg-[#fffafd] px-3.5 py-3"
        >
          {/* Carousel Header + Hold-to-Compare */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9c7b87]">
              Filters ({FILTER_PRESETS.length})
            </span>

            {filterPreset !== "natural" || effectId !== "none" ? (
              <button
                type="button"
                onPointerDown={() => setIsComparingOriginal(true)}
                onPointerUp={() => setIsComparingOriginal(false)}
                onPointerLeave={() => setIsComparingOriginal(false)}
                onPointerCancel={() => setIsComparingOriginal(false)}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    setIsComparingOriginal(true);
                  }
                }}
                onKeyUp={() => setIsComparingOriginal(false)}
                onBlur={() => setIsComparingOriginal(false)}
                aria-pressed={isComparingOriginal}
                title="Press and hold to compare with original unfiltered camera"
                className={`select-none rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
                  isComparingOriginal
                    ? "border-[#c77d99] bg-[#d58ba5] text-white"
                    : "border-[#e3c3d0] bg-white text-[#755762] hover:bg-[#fceaf1]"
                }`}
              >
                {isComparingOriginal ? "Showing Original" : "Hold to Compare"}
              </button>
            ) : null}
          </div>

          {/* All Available Filters Horizontally Scrollable Carousel */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Scroll filters left"
              onClick={() => {
                filterStripRef.current?.scrollBy({
                  left: -220,
                  behavior: "smooth",
                });
              }}
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#eed8e1] bg-white text-xs font-semibold text-[#755762] transition hover:bg-[#fceaf1] sm:inline-flex"
            >
              ‹
            </button>

            <div
              ref={filterStripRef}
              role="listbox"
              aria-label="All camera filters"
              onWheel={(e) => {
                const el = filterStripRef.current;
                if (!el) return;
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  el.scrollLeft += e.deltaY;
                }
              }}
              className="flex min-w-0 flex-1 snap-x snap-mandatory items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-1 touch-pan-x"
            >
              {FILTER_PRESETS.map((preset) => {
                const selected = filterPreset === preset.id;
                const displayName =
                  preset.id === "natural" ? "Original" : preset.name;
                return (
                  <button
                    key={preset.id}
                    ref={(el) => {
                      filterButtonRefs.current[preset.id] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => onSelectFilterPreset(preset.id)}
                    title={`${displayName} — ${preset.tagline}`}
                    className={`inline-flex shrink-0 snap-center items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] transition ${
                      selected
                        ? "border-[#29252d] bg-[#fff09a] font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d]"
                        : "border-[#29252d]/20 bg-white font-medium text-[#29252d]/80 hover:border-[#29252d]/50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                      style={{ background: preset.swatchGradient }}
                    />
                    <span className="whitespace-nowrap">{displayName}</span>
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="text-[10px] font-bold text-[#b85a7d]"
                      >
                        ✓
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Scroll filters right"
              onClick={() => {
                filterStripRef.current?.scrollBy({
                  left: 220,
                  behavior: "smooth",
                });
              }}
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#eed8e1] bg-white text-xs font-semibold text-[#755762] transition hover:bg-[#fceaf1] sm:inline-flex"
            >
              ›
            </button>
          </div>

          {/* All Live Effects Strip + Inline Intensity */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9c7b87]">
                Live FX
              </span>
              <button
                type="button"
                aria-label="Scroll live effects left"
                onClick={() => {
                  effectStripRef.current?.scrollBy({
                    left: -200,
                    behavior: "smooth",
                  });
                }}
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#eed8e1] bg-white text-xs font-semibold text-[#755762] transition hover:bg-[#fceaf1] sm:inline-flex"
              >
                ‹
              </button>
              <div
                ref={effectStripRef}
                role="listbox"
                aria-label="All live camera effects"
                onWheel={(e) => {
                  const el = effectStripRef.current;
                  if (!el) return;
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    el.scrollLeft += e.deltaY;
                  }
                }}
                className="flex min-w-0 flex-1 snap-x snap-mandatory items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5 touch-pan-x"
              >
                {CAMERA_EFFECT_DEFINITIONS.map((def) => {
                  const selected = effectId === def.id;
                  return (
                    <button
                      key={def.id}
                      ref={(el) => {
                        effectButtonRefs.current[def.id] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => onSelectEffect(def.id)}
                      title={def.description}
                      className={`shrink-0 snap-center rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? "border-[#29252d] bg-[#b9d8ff] font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d]"
                          : "border-[#29252d]/20 bg-white text-[#29252d]/80 hover:border-[#29252d]/50"
                      }`}
                    >
                      {def.name}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-label="Scroll live effects right"
                onClick={() => {
                  effectStripRef.current?.scrollBy({
                    left: 200,
                    behavior: "smooth",
                  });
                }}
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#eed8e1] bg-white text-xs font-semibold text-[#755762] transition hover:bg-[#fceaf1] sm:inline-flex"
              >
                ›
              </button>
              {onOpenAllFiltersAndFx ? (
                <button
                  type="button"
                  onClick={onOpenAllFiltersAndFx}
                  className="shrink-0 rounded-full border border-[#e3c3d0] bg-[#fff5f8] px-2.5 py-1 text-[11px] font-semibold text-[#8c4b64] hover:bg-[#fceaf1]"
                >
                  FX Panel…
                </button>
              ) : null}
            </div>

            {activeEffectDef.supportsIntensity && onChangeEffectIntensity ? (
              <div className="flex items-center gap-2 rounded-full border border-[#eed8e1] bg-white px-3 py-1">
                <label
                  htmlFor="inline-camera-fx-intensity"
                  className="text-[10px] font-semibold text-[#755762]"
                >
                  {activeEffectDef.name}
                </label>
                <input
                  id="inline-camera-fx-intensity"
                  type="range"
                  min={EFFECT_INTENSITY_LIMITS.min}
                  max={EFFECT_INTENSITY_LIMITS.max}
                  step={EFFECT_INTENSITY_LIMITS.step}
                  value={safeIntensity}
                  onChange={(e) =>
                    onChangeEffectIntensity(Number(e.target.value))
                  }
                  aria-label="Live camera effect intensity"
                  className="h-1.5 w-20 cursor-pointer accent-[#d58ba5]"
                />
                <span className="w-7 text-right text-[10px] font-semibold tabular-nums text-[#8c4b64]">
                  {safeIntensity}%
                </span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
