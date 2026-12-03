"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StudioBrandMark } from "@/components/ui/studio-doodles";
import { CameraEffectsPanel } from "@/components/camera/camera-effects-panel";
import { CameraToolbar } from "@/components/camera/camera-toolbar";
import { CameraViewport } from "@/components/camera/camera-viewport";
import { LiveLayoutPreview } from "@/components/camera/live-layout-preview";
import { CaptureControls } from "@/components/capture/capture-controls";
import { CaptureSettingsPanel } from "@/components/capture/capture-settings-panel";
import { CompletedCollection } from "@/components/capture/completed-collection";
import { PhotoThumbnails } from "@/components/capture/photo-thumbnails";
import { GroupBoothPanel } from "@/components/group/group-booth-panel";
import { LayoutSelector } from "@/components/layouts/layout-selector";
import { TemplateSelector } from "@/components/layouts/template-selector";
import { ThemeBrowser } from "@/components/themes/theme-browser";
import { useCamera } from "@/hooks/use-camera";
import { useCapture } from "@/hooks/use-capture";
import { downloadCurrentPhotoStrip } from "@/lib/export/instant-download";
import {
  getActiveTurnParticipant,
  startGroupSession,
  useGroupStore,
} from "@/lib/group-store";
import {
  resetCameraEffects,
  setCameraEffect,
  setCameraEffectIntensity,
  setCameraFilterPreset,
  useCameraEffects,
} from "@/lib/camera-effects-store";
import { getLayoutDefinition, getTemplateById } from "@/lib/layout-engine";
import {
  applyLayoutTemplate,
  getLayoutSessionSnapshot,
  resolveFreeformSlotPhotos,
  resolveSlotPhotos,
  selectLayout,
  selectOrientation,
  useLayoutSessionStore,
} from "@/lib/layout-session-store";
import { syncCaptureCountWithLayout } from "@/lib/photo-session-store";
import {
  applyThemePack,
  revertThemePack,
  useThemeStore,
} from "@/lib/themes/theme-store";
import { QUICK_CREATE_DIRECTIONS } from "@/lib/randomizer/engine";
import {
  quickCreate,
  surpriseMe,
  undoLastRandomization,
  useRandomizerStore,
} from "@/lib/randomizer/randomizer-store";
import {
  QUICK_CREATE_DIRECTION_IDS,
  type QuickCreateDirectionId,
} from "@/types/randomizer";
import type { LayoutId, TemplateId } from "@/types/layout";
import type { CapturedPhoto, PhotoCount } from "@/types/photo-booth";

type BoothSetupTab =
  | "group"
  | "themes"
  | "layout"
  | "templates"
  | "effects"
  | "settings";

export default function CameraPage() {
  const beforeSwitchRef = useRef<() => void>(() => {});
  const [setupTab, setSetupTab] = useState<BoothSetupTab>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("group") === "1") {
        return "group";
      }
      const tabParam = params.get("tab");
      if (tabParam === "templates" || tabParam === "themes") {
        return tabParam;
      }
    }
    return "layout";
  });
  const cameraEffects = useCameraEffects();
  const groupState = useGroupStore();
  const [dockDownloading, setDockDownloading] = useState(false);
  const { activeThemeId, revertSnapshot: themeRevertSnapshot } =
    useThemeStore();
  const { history: randomizerHistory, lastDirection: randomizerLastDirection } =
    useRandomizerStore();
  const appliedQuickParamRef = useRef(false);

  const camera = useCamera({
    onBeforeStreamSwitch: () => {
      beforeSwitchRef.current();
    },
  });

  const isCameraReady = camera.status === "ready" && camera.isVideoReady;

  const capture = useCapture({
    videoRef: camera.videoRef,
    isCameraReady,
    isMirrored: camera.isMirrored,
  });

  const { customization, slotPhotoIds, freeformSlots } =
    useLayoutSessionStore();

  useEffect(() => {
    beforeSwitchRef.current = capture.pauseForCameraSwitch;
  }, [capture.pauseForCameraSwitch]);

  useEffect(() => {
    if (appliedQuickParamRef.current || typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const quickParam = params.get("quick");
    if (
      quickParam &&
      (QUICK_CREATE_DIRECTION_IDS as readonly string[]).includes(quickParam)
    ) {
      appliedQuickParamRef.current = true;
      quickCreate(quickParam as QuickCreateDirectionId, []);
      const nextDef = getLayoutDefinition(
        getLayoutSessionSnapshot().customization.layoutId
      );
      syncCaptureCountWithLayout(nextDef.slotCount as PhotoCount);
    }
    if (params.get("group") === "1") {
      appliedQuickParamRef.current = true;
      startGroupSession();
    }
  }, []);

  const activeLayoutDef = getLayoutDefinition(customization.layoutId);

  const availablePhotos = useMemo(
    () =>
      capture.slots.filter((photo): photo is CapturedPhoto => photo !== null),
    [capture.slots]
  );

  const resolvedSlotPhotos = useMemo(() => {
    if (customization.mode === "playground") {
      return resolveFreeformSlotPhotos(availablePhotos, freeformSlots);
    }
    return resolveSlotPhotos(
      availablePhotos,
      activeLayoutDef.slotCount,
      slotPhotoIds
    );
  }, [
    activeLayoutDef.slotCount,
    availablePhotos,
    customization.mode,
    freeformSlots,
    slotPhotoIds,
  ]);

  const handleSelectLayout = useCallback(
    (layoutId: LayoutId) => {
      selectLayout(layoutId);
      if (capture.phase === "idle" && capture.capturedCount === 0) {
        const def = getLayoutDefinition(layoutId);
        syncCaptureCountWithLayout(def.slotCount as PhotoCount);
      }
    },
    [capture.capturedCount, capture.phase]
  );

  const handleSelectTemplate = useCallback(
    (templateId: TemplateId) => {
      applyLayoutTemplate(templateId);
      if (capture.phase === "idle" && capture.capturedCount === 0) {
        const template = getTemplateById(templateId);
        const def = getLayoutDefinition(template.settings.layoutId);
        syncCaptureCountWithLayout(def.slotCount as PhotoCount);
      }
    },
    [capture.capturedCount, capture.phase]
  );

  const isAutoCapturing =
    capture.phase === "countdown" ||
    capture.phase === "interval" ||
    capture.phase === "capturing";

  const showThumbnailsStrip =
    !isAutoCapturing &&
    (capture.capturedCount > 0 ||
      capture.phase === "manual_active" ||
      capture.phase === "paused");

  return (
    <main className="pretty-paper-bg relative min-h-screen overflow-x-hidden text-[#29252d]">
      {/* Soft pastel decorative background blurs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#f6b8cc] opacity-30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#b9d8ff] opacity-35 blur-3xl"
      />

      {/* Top navigation */}
      <header className="pretty-page-header relative z-10">
        <Link href="/" className="transition hover:opacity-85">
          <StudioBrandMark />
        </Link>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <span
            aria-hidden="true"
            className="hidden text-xs tracking-[0.25em] text-[#b58b9b] md:inline"
          >
            PHOTO BOOTH STUDIO 🎀
          </span>
          {capture.capturedCount > 0 && !isAutoCapturing && (
            <Link
              href="/editor"
              className="rounded-full bg-[#d994ad] px-4 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-[#c77d99]"
            >
              Layout Studio ({capture.capturedCount}) →
            </Link>
          )}
          {!isAutoCapturing && (
            <Link
              href="/creations"
              className="rounded-full border border-[#edd0dc] bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#7d5e69] shadow-2xs transition hover:bg-[#fcecf2]"
            >
              Creations
            </Link>
          )}
          <Link
            href="/"
            className="rounded-full border border-[#edd0dc] bg-white/80 px-4 py-1.5 text-xs font-medium text-[#7d5e69] shadow-sm transition hover:bg-[#fcecf2]"
          >
            Home
          </Link>
        </div>
      </header>

      {/* Main Booth Workspace */}
      <div className="pretty-page-shell relative z-10 space-y-5">
        {/* Completed collection showcase — immediately visible at top without scrolling */}
        {capture.phase === "completed" && (
          <CompletedCollection
            slots={capture.slots}
            resolvedSlotPhotos={resolvedSlotPhotos}
            isCameraReady={isCameraReady}
            onRetakePhoto={capture.retakePhoto}
            onRestartSession={capture.restartSession}
            onResetSession={capture.resetSession}
          />
        )}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
          {/* 1. Webcam Preview & Essential Session Controls (Left top on desktop, First on mobile) */}
          <div className="min-w-0 space-y-3 lg:col-span-8">
            <CameraToolbar
              status={camera.status}
              devices={camera.devices}
              activeDeviceId={camera.activeDeviceId}
              facingMode={camera.facingMode}
              isMirrored={camera.isMirrored}
              disabled={capture.phase === "capturing"}
              activeLookLabel={
                cameraEffects.effectId !== "none"
                  ? `${cameraEffects.filterPreset} + ${cameraEffects.effectId}`
                  : cameraEffects.filterPreset !== "natural"
                    ? `Filter: ${cameraEffects.filterPreset}`
                    : "Filters & FX"
              }
              onOpenEffects={
                !isAutoCapturing ? () => setSetupTab("effects") : undefined
              }
              onSelectDevice={(id) => {
                void camera.selectDevice(id);
              }}
              onSwitchFacingMode={() => {
                void camera.switchFacingMode();
              }}
              onToggleMirror={camera.toggleMirror}
            />

            <CameraViewport
              videoRef={camera.videoRef}
              status={camera.status}
              isVideoReady={camera.isVideoReady}
              isMirrored={camera.isMirrored}
              errorMessage={camera.errorMessage}
              phase={capture.phase}
              captureMode={capture.settings.mode}
              remainingSeconds={capture.remainingSeconds}
              capturedCount={capture.capturedCount}
              totalCount={capture.settings.photoCount}
              retakeSlotIndex={capture.retakeSlotIndex}
              isFlashing={capture.isFlashing}
              filterPreset={cameraEffects.filterPreset}
              effectId={cameraEffects.effectId}
              effectIntensity={cameraEffects.intensity}
              onSelectFilterPreset={setCameraFilterPreset}
              onSelectEffect={(id) => setCameraEffect(id)}
              onChangeEffectIntensity={setCameraEffectIntensity}
              onOpenAllFiltersAndFx={() => setSetupTab("effects")}
              onStartSession={capture.startSession}
              onCaptureManualPhoto={() => {
                void capture.captureManualPhoto();
              }}
              onPauseSession={capture.pauseSession}
              onResumeSession={capture.resumeSession}
              onRetryCamera={() => {
                void camera.startCamera();
              }}
              onVideoLoaded={camera.handleVideoLoaded}
            />

            <CaptureControls
              mode={capture.settings.mode}
              phase={capture.phase}
              isCameraReady={isCameraReady}
              capturedCount={capture.capturedCount}
              totalCount={capture.settings.photoCount}
              retakeSlotIndex={capture.retakeSlotIndex}
              captureError={capture.captureError}
              settings={capture.settings}
              onUpdateSettings={(patch) => {
                if (patch.mode) capture.setCaptureMode(patch.mode);
                if (patch.photoCount) capture.setPhotoCount(patch.photoCount);
                if (patch.countdownSeconds)
                  capture.setCountdownSeconds(patch.countdownSeconds);
              }}
              onStartSession={capture.startSession}
              onPauseSession={capture.pauseSession}
              onResumeSession={capture.resumeSession}
              onCancelSession={capture.cancelSession}
              onRestartSession={capture.restartSession}
              onResetSession={capture.resetSession}
              onCaptureManualPhoto={() => {
                void capture.captureManualPhoto();
              }}
            />

            {groupState.enabled ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f2d6e0] bg-white/85 px-4 py-2 text-xs text-[#654c55] shadow-xs">
                <span className="font-semibold">
                  Group Booth
                  {groupState.groupName.trim()
                    ? ` · ${groupState.groupName.trim()}`
                    : ""}
                </span>
                {groupState.captureMode === "individual-turns" ? (
                  (() => {
                    const turnOwner = getActiveTurnParticipant();
                    return turnOwner ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff0f6] px-2.5 py-0.5 font-semibold text-[#8c4b64]">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: turnOwner.color }}
                          className="h-2.5 w-2.5 rounded-full"
                        />
                        Turn: {turnOwner.name}
                      </span>
                    ) : null;
                  })()
                ) : (
                  <span className="text-[11px] text-[#8d6e79]">
                    {groupState.captureMode === "group-sequence"
                      ? "Group Sequence"
                      : "Free Group Capture"}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {/* 2. Live Layout Preview & Shot Strip (Right sticky column on desktop, Second on mobile) */}
          <div
            className={`space-y-4 lg:sticky lg:top-4 lg:col-span-4 ${
              !isAutoCapturing ? "lg:row-span-2" : ""
            }`}
          >
            <LiveLayoutPreview
              customization={customization}
              availablePhotos={availablePhotos}
              resolvedSlotPhotos={resolvedSlotPhotos}
              freeformSlots={
                customization.mode === "playground" ? freeformSlots : undefined
              }
              configuredPhotoCount={capture.settings.photoCount}
              phase={capture.phase}
              onAlignPhotoCount={capture.alignPhotoCountWithLayout}
            />

            {showThumbnailsStrip && (
              <PhotoThumbnails
                slots={capture.slots}
                resolvedSlotPhotos={resolvedSlotPhotos}
                phase={capture.phase}
                targetSlotIndex={capture.targetSlotIndex}
                retakeSlotIndex={capture.retakeSlotIndex}
                isCameraReady={isCameraReady}
                onRetakePhoto={capture.retakePhoto}
              />
            )}
          </div>

          {/* 3. Pre-Capture Layout, Template & Capture Settings (Hidden during active auto capture to preserve minimal HUD) */}
          {!isAutoCapturing && (
            <div className="space-y-4 lg:col-span-8">
              <nav
                aria-label="Pre-capture setup tabs"
                className="grid grid-cols-3 gap-1 rounded-3xl border-[1.5px] border-[#29252d]/20 bg-white/95 p-1.5 shadow-[0_4px_0_rgba(41,37,45,0.08)] backdrop-blur-sm sm:grid-cols-6 sm:rounded-full"
              >
                {(
                  [
                    {
                      id: "group",
                      label: groupState.enabled ? "Group •" : "Group",
                    },
                    { id: "themes", label: "Themes" },
                    {
                      id: "layout",
                      label: `Layout (${activeLayoutDef.shortName})`,
                    },
                    { id: "templates", label: "Templates" },
                    {
                      id: "effects",
                      label:
                        cameraEffects.filterPreset !== "natural" ||
                        cameraEffects.effectId !== "none"
                          ? "FX •"
                          : "Filters & FX",
                    },
                    {
                      id: "settings",
                      label: `Capture (${capture.settings.photoCount})`,
                    },
                  ] as const
                ).map((tab) => {
                  const active = setupTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSetupTab(tab.id)}
                      className={`min-h-9 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "border border-[#29252d] bg-[#f6b8cc] text-[#29252d] shadow-[1.5px_1.5px_0_#29252d]"
                          : "text-[#29252d]/75 hover:bg-[#fff09a]/45"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {setupTab === "group" && (
                <GroupBoothPanel
                  groupState={groupState}
                  availablePhotos={availablePhotos}
                  context="camera"
                />
              )}

              {setupTab === "themes" && (
                <div className="space-y-4">
                  <div className="rounded-3xl border border-[#f2dce5] bg-white/85 p-4 shadow-md shadow-[#e6c5d2]/20 backdrop-blur-sm">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9c7b87]">
                        Quick Create &amp; Surprise Me
                      </span>
                      <div className="flex items-center gap-1.5">
                        {randomizerHistory.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => undoLastRandomization()}
                            className="rounded-full border border-[#edd0dc] bg-[#fff8fa] px-2.5 py-1 text-[11px] font-medium text-[#755762] hover:bg-[#fcecf2]"
                          >
                            ↶ Undo
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            surpriseMe(availablePhotos);
                            if (
                              capture.phase === "idle" &&
                              capture.capturedCount === 0
                            ) {
                              const nextDef = getLayoutDefinition(
                                getLayoutSessionSnapshot().customization.layoutId
                              );
                              syncCaptureCountWithLayout(
                                nextDef.slotCount as PhotoCount
                              );
                            }
                          }}
                          className="rounded-full bg-[#d994ad] px-3 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-[#c77d99]"
                        >
                          ✨ Surprise Me
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_CREATE_DIRECTIONS.map((dir) => {
                        const active = randomizerLastDirection === dir.id;
                        return (
                          <button
                            key={dir.id}
                            type="button"
                            onClick={() => {
                              quickCreate(dir.id, availablePhotos);
                              if (
                                capture.phase === "idle" &&
                                capture.capturedCount === 0
                              ) {
                                const nextDef = getLayoutDefinition(
                                  getLayoutSessionSnapshot().customization
                                    .layoutId
                                );
                                syncCaptureCountWithLayout(
                                  nextDef.slotCount as PhotoCount
                                );
                              }
                            }}
                            style={{
                              backgroundColor: active
                                ? "#d58ba5"
                                : dir.accentBg,
                              color: active ? "#ffffff" : dir.accentText,
                            }}
                            className="rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-90"
                          >
                            {dir.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <ThemeBrowser
                  activeThemeId={activeThemeId}
                  canRevert={themeRevertSnapshot !== null}
                  hasExistingOverlays={false}
                  context="camera"
                  onApplyTheme={(themeId, options) => {
                    applyThemePack(themeId, availablePhotos, {
                      ...options,
                      contentMode: "replace",
                    });
                    if (
                      capture.phase === "idle" &&
                      capture.capturedCount === 0
                    ) {
                      const nextDef = getLayoutDefinition(
                        getLayoutSessionSnapshot().customization.layoutId
                      );
                      syncCaptureCountWithLayout(
                        nextDef.slotCount as PhotoCount
                      );
                    }
                  }}
                  onRevertTheme={() => {
                    revertThemePack();
                  }}
                />
                </div>
              )}

              {setupTab === "layout" && (
                <LayoutSelector
                  selectedLayoutId={customization.layoutId}
                  orientation={customization.orientation}
                  availablePhotoCount={availablePhotos.length}
                  context="camera"
                  configuredPhotoCount={capture.settings.photoCount}
                  onSelectLayout={handleSelectLayout}
                  onSelectOrientation={selectOrientation}
                />
              )}

              {setupTab === "templates" && (
                <TemplateSelector
                  activeTemplateId={customization.activeTemplateId}
                  onSelectTemplate={handleSelectTemplate}
                />
              )}

              {setupTab === "effects" && (
                <div className="rounded-3xl border border-[#f2dce5] bg-white/85 p-5 shadow-md shadow-[#e6c5d2]/20 backdrop-blur-sm">
                  <CameraEffectsPanel
                    filterPreset={cameraEffects.filterPreset}
                    effectId={cameraEffects.effectId}
                    effectIntensity={cameraEffects.intensity}
                    onSelectFilterPreset={setCameraFilterPreset}
                    onSelectEffect={(id) => setCameraEffect(id)}
                    onChangeEffectIntensity={setCameraEffectIntensity}
                    onResetAll={resetCameraEffects}
                  />
                </div>
              )}

              {setupTab === "settings" && (
                <CaptureSettingsPanel
                  settings={capture.settings}
                  phase={capture.phase}
                  layoutSlotCount={activeLayoutDef.slotCount as PhotoCount}
                  isPhotoCountCustomized={capture.isPhotoCountCustomized}
                  onSelectPhotoCount={capture.setPhotoCount}
                  onAlignPhotoCountWithLayout={
                    capture.alignPhotoCountWithLayout
                  }
                  onSelectCountdown={capture.setCountdownSeconds}
                  onSelectInterval={capture.setIntervalSeconds}
                  onSelectMode={capture.setCaptureMode}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Sticky Dock after Session Completion: Download & Edit immediately reachable */}
      {capture.phase === "completed" ? (
        <div
          aria-label="Completed session mobile actions"
          className="pretty-mobile-dock"
        >
          <button
            type="button"
            disabled={dockDownloading}
            onClick={async () => {
              setDockDownloading(true);
              try {
                await downloadCurrentPhotoStrip(resolvedSlotPhotos);
              } finally {
                setDockDownloading(false);
              }
            }}
            className="min-h-11 flex-1 rounded-full border-[1.5px] border-[#29252d] bg-[#c9e8c5] px-3 py-2 text-xs font-bold text-[#29252d] shadow-[2px_2px_0_#29252d] disabled:opacity-50"
          >
            {dockDownloading ? "Exporting…" : "↓ Download Strip"}
          </button>
          <Link
            href="/editor"
            className="pretty-btn-primary inline-flex min-h-11 flex-1 items-center justify-center rounded-full px-3 py-2 text-xs font-bold"
          >
            Edit Strip →
          </Link>
        </div>
      ) : null}
    </main>
  );
}
