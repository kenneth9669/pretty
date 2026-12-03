import { useSyncExternalStore } from "react";
import {
  getCameraEffectsSnapshot,
  setCameraEffect,
  setCameraFilterPreset,
  type CameraEffectsState,
} from "@/lib/camera-effects-store";
import {
  applyLayoutTemplate,
  getLayoutSessionSnapshot,
  restoreLayoutSessionState,
  selectLayout,
  selectOrientation,
  setCustomCanvasAspect,
  updateLayoutCustomization,
  type LayoutSessionState,
} from "@/lib/layout-session-store";
import {
  clonePhotoEditState,
  isDefaultAdjustments,
} from "@/lib/photo-edit-engine";
import {
  applyPhotoFilterPreset,
  getPhotoEditState,
  restorePhotoEditState,
} from "@/lib/photo-edit-store";
import {
  addStickerToScope,
  clearStickersInScope,
  getPlacedStickersForScope,
  restoreStickersInScope,
} from "@/lib/sticker-store";
import {
  addTextLayerToScope,
  clearTextLayersInScope,
  getTextLayersForScope,
  restoreTextLayersInScope,
  updateTextLayer,
  updateTextLayerStyle,
} from "@/lib/text-store";
import { getThemePackById } from "@/lib/themes/theme-packs";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export interface ThemeRevertSnapshot {
  previousThemeId: string | null;
  layoutState: LayoutSessionState;
  compositionStickers: PlacedSticker[];
  compositionTextLayers: PlacedTextLayer[];
  photoEdits: Record<string, PhotoEditState>;
  cameraEffects: CameraEffectsState;
}

export interface ThemeStoreState {
  activeThemeId: string | null;
  lastAppliedAt: number | null;
  revertSnapshot: ThemeRevertSnapshot | null;
}

export interface ApplyThemeOptions {
  /** "merge" keeps existing user stickers/text; "replace" clears composition stickers/text first. Default: "merge" */
  contentMode?: "merge" | "replace";
  /** Apply theme recommended layout, orientation, aspect ratio & frame style. Default: true */
  applyLayout?: boolean;
  /** Apply theme filter preset to existing captured photos (always preserves crop). Default: true */
  applyFilterToPhotos?: boolean;
  /** When true, preserves existing custom tone adjustments on already-edited photos. Default: true */
  preserveCustomToneAdjustments?: boolean;
}

type Listener = () => void;

let state: ThemeStoreState = {
  activeThemeId: null,
  lastAppliedAt: null,
  revertSnapshot: null,
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeThemeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getThemeStoreSnapshot(): ThemeStoreState {
  return state;
}

const SERVER_SNAPSHOT: ThemeStoreState = {
  activeThemeId: null,
  lastAppliedAt: null,
  revertSnapshot: null,
};

export function getThemeStoreServerSnapshot(): ThemeStoreState {
  return SERVER_SNAPSHOT;
}

export function useThemeStore(): ThemeStoreState {
  return useSyncExternalStore(
    subscribeThemeStore,
    getThemeStoreSnapshot,
    getThemeStoreServerSnapshot
  );
}

function captureRevertSnapshot(
  availablePhotos: readonly CapturedPhoto[]
): ThemeRevertSnapshot {
  const layoutSnap = getLayoutSessionSnapshot();
  const compStickers = getPlacedStickersForScope({ kind: "composition" }).map(
    (s) => ({ ...s })
  );
  const compText = getTextLayersForScope({ kind: "composition" }).map((l) => ({
    ...l,
    style: { ...l.style },
  }));
  const photoEdits: Record<string, PhotoEditState> = {};
  for (const photo of availablePhotos) {
    photoEdits[photo.id] = clonePhotoEditState(getPhotoEditState(photo.id));
  }

  return {
    previousThemeId: state.activeThemeId,
    layoutState: {
      ...layoutSnap,
      customization: {
        ...layoutSnap.customization,
        customCanvas: layoutSnap.customization.customCanvas
          ? { ...layoutSnap.customization.customCanvas }
          : undefined,
      },
      slotPhotoIds: [...layoutSnap.slotPhotoIds],
      freeformSlots: layoutSnap.freeformSlots.map((slot) => ({ ...slot })),
      savedArrangements: layoutSnap.savedArrangements.map((arr) => ({ ...arr })),
    },
    compositionStickers: compStickers,
    compositionTextLayers: compText,
    photoEdits,
    cameraEffects: { ...getCameraEffectsSnapshot() },
  };
}

/**
 * Applies a Theme Pack cohesively across layout, background/paper texture,
 * frame style, aspect ratio, photo filter (non-destructive), camera recommendation,
 * stickers, and typography overlays. Captures a full snapshot for one-click revert.
 */
export function applyThemePack(
  themeId: string,
  availablePhotos: readonly CapturedPhoto[],
  options?: ApplyThemeOptions
): boolean {
  const theme = getThemePackById(themeId);
  if (!theme) {
    return false;
  }

  const contentMode = options?.contentMode ?? "merge";
  const applyLayout = options?.applyLayout ?? true;
  const applyFilterToPhotos = options?.applyFilterToPhotos ?? true;
  const preserveCustomTone = options?.preserveCustomToneAdjustments ?? true;

  const snapshot = captureRevertSnapshot(availablePhotos);

  // 1. Layout, template, background, paper texture & aspect ratio
  if (applyLayout) {
    applyLayoutTemplate(theme.templateId);
    if (!theme.freeformSlots?.length) {
      selectLayout(theme.recommendedLayoutId);
    }
    selectOrientation(theme.recommendedOrientation);
    setCustomCanvasAspect(theme.recommendedAspectRatio);
    updateLayoutCustomization({
      backgroundColor: theme.backgroundColor,
      paperTexture: theme.paperTexture,
      borderEnabled: theme.borderEnabled,
      borderWidth: theme.borderWidth,
      borderColor: theme.borderColor,
      cornerRadius: theme.cornerRadius,
      spacing: theme.spacing,
      globalShadow: theme.globalShadow,
    });
  } else {
    updateLayoutCustomization({
      backgroundColor: theme.backgroundColor,
      paperTexture: theme.paperTexture,
      borderEnabled: theme.borderEnabled,
      borderWidth: theme.borderWidth,
      borderColor: theme.borderColor,
      cornerRadius: theme.cornerRadius,
      spacing: theme.spacing,
      globalShadow: theme.globalShadow,
    });
  }

  // 2. Non-destructive photo filter application (preserves crop & optionally custom tone)
  if (applyFilterToPhotos) {
    for (const photo of availablePhotos) {
      const current = getPhotoEditState(photo.id);
      if (preserveCustomTone && !isDefaultAdjustments(current.adjustments)) {
        restorePhotoEditState(photo.id, {
          ...current,
          preset: theme.filterPreset,
          adjustments: { ...current.adjustments },
        });
      } else {
        applyPhotoFilterPreset(photo.id, theme.filterPreset);
      }
    }
  }

  // 3. Camera preview filter & optional effect recommendation (live camera only)
  setCameraFilterPreset(theme.filterPreset);
  if (theme.recommendedEffect) {
    setCameraEffect(
      theme.recommendedEffect.effectId,
      theme.recommendedEffect.intensity
    );
  } else {
    setCameraEffect("none");
  }

  // 4. Stickers & typography overlays (merge by default so user work is never silently lost)
  const compScope = { kind: "composition" } as const;
  if (contentMode === "replace") {
    clearStickersInScope(compScope);
    clearTextLayersInScope(compScope);
  }

  for (const sticker of theme.stickers) {
    addStickerToScope(compScope, sticker.stickerId, {
      x: sticker.x,
      y: sticker.y,
      scale: sticker.scale,
      rotation: sticker.rotation,
    });
  }

  for (const textItem of theme.textPresets) {
    const created = addTextLayerToScope(
      compScope,
      textItem.presetId,
      textItem.text
    );
    updateTextLayer(compScope, created.id, {
      x: textItem.x,
      y: textItem.y,
      scale: textItem.scale,
      rotation: textItem.rotation,
    });
    if (textItem.colorOverride) {
      updateTextLayerStyle(compScope, created.id, {
        color: textItem.colorOverride,
      });
    }
  }

  state = {
    activeThemeId: theme.id,
    lastAppliedAt: Date.now(),
    revertSnapshot: snapshot,
  };
  emitChange();
  return true;
}

/**
 * Reverts the most recently applied Theme Pack, restoring layout, background,
 * composition stickers, text layers, photo edits, and camera recommendations.
 */
export function revertThemePack(): boolean {
  const snap = state.revertSnapshot;
  if (!snap) {
    return false;
  }

  restoreLayoutSessionState(snap.layoutState);
  restoreStickersInScope({ kind: "composition" }, snap.compositionStickers);
  restoreTextLayersInScope({ kind: "composition" }, snap.compositionTextLayers);

  for (const [photoId, edit] of Object.entries(snap.photoEdits)) {
    restorePhotoEditState(photoId, edit);
  }

  setCameraFilterPreset(snap.cameraEffects.filterPreset);
  setCameraEffect(snap.cameraEffects.effectId, snap.cameraEffects.intensity);

  state = {
    activeThemeId: snap.previousThemeId,
    lastAppliedAt: null,
    revertSnapshot: null,
  };
  emitChange();
  return true;
}

export function resetThemeStoreForTesting(): void {
  state = {
    activeThemeId: null,
    lastAppliedAt: null,
    revertSnapshot: null,
  };
  emitChange();
}
