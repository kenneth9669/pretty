import { useSyncExternalStore } from "react";
import {
  getCameraEffectsSnapshot,
  setCameraEffect,
  setCameraFilterPreset,
} from "@/lib/camera-effects-store";
import {
  getGroupSessionSnapshot,
  selectBestGroupLayoutForParticipants,
} from "@/lib/group-store";
import {
  getLayoutSessionSnapshot,
  restoreLayoutSessionState,
  selectLayout,
  selectOrientation,
  setCustomCanvasAspect,
  setDecorationStyle,
  updateFreeformSlot,
  updateLayoutCustomization,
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
  createSeededRng,
  pickCoherentStickers,
  pickCompatibleLayout,
  pickCuratedBackground,
  pickRandomDecoration,
  pickRandomFilterPreset,
  pickRandomFrameTreatment,
  pickReadableTypography,
  selectThemeForDirection,
} from "@/lib/randomizer/engine";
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
import {
  applyThemePack,
  getThemeStoreSnapshot,
  type ThemeRevertSnapshot,
} from "@/lib/themes/theme-store";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import {
  RANDOMIZER_LOCK_KEYS,
  type QuickCreateDirectionId,
  type RandomizerHistoryEntry,
  type RandomizerLockKey,
  type RandomizerLocks,
} from "@/types/randomizer";

const MAX_RANDOMIZER_HISTORY = 12;

export const DEFAULT_RANDOMIZER_LOCKS: RandomizerLocks = {
  theme: false,
  layout: false,
  filter: false,
  background: false,
  stickers: false,
  typography: false,
  frames: false,
  decorations: false,
};

export interface RandomizerStoreState {
  locks: RandomizerLocks;
  history: RandomizerHistoryEntry[];
  lastDirection: QuickCreateDirectionId | null;
}

type Listener = () => void;

let state: RandomizerStoreState = {
  locks: { ...DEFAULT_RANDOMIZER_LOCKS },
  history: [],
  lastDirection: null,
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeRandomizerStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRandomizerStoreSnapshot(): RandomizerStoreState {
  return state;
}

const SERVER_SNAPSHOT: RandomizerStoreState = {
  locks: DEFAULT_RANDOMIZER_LOCKS,
  history: [],
  lastDirection: null,
};

export function getRandomizerStoreServerSnapshot(): RandomizerStoreState {
  return SERVER_SNAPSHOT;
}

export function useRandomizerStore(): RandomizerStoreState {
  return useSyncExternalStore(
    subscribeRandomizerStore,
    getRandomizerStoreSnapshot,
    getRandomizerStoreServerSnapshot
  );
}

function createHistoryId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `rnd-${crypto.randomUUID()}`;
  }
  return `rnd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function captureSnapshot(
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
    previousThemeId: getThemeStoreSnapshot().activeThemeId,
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

function pushHistory(
  label: string,
  snapshot: ThemeRevertSnapshot,
  themeId: string | null,
  lastDirection: QuickCreateDirectionId | null
): void {
  const entry: RandomizerHistoryEntry = {
    id: createHistoryId(),
    label,
    createdAt: Date.now(),
    themeId,
    snapshot,
  };
  const nextHistory = [entry, ...state.history].slice(0, MAX_RANDOMIZER_HISTORY);
  state = {
    ...state,
    history: nextHistory,
    lastDirection,
  };
  emitChange();
}

function restoreSnapshot(snapshot: ThemeRevertSnapshot): void {
  restoreLayoutSessionState(snapshot.layoutState);
  restoreStickersInScope({ kind: "composition" }, snapshot.compositionStickers);
  restoreTextLayersInScope({ kind: "composition" }, snapshot.compositionTextLayers);

  for (const [photoId, edit] of Object.entries(snapshot.photoEdits)) {
    restorePhotoEditState(photoId, edit);
  }

  setCameraFilterPreset(snapshot.cameraEffects.filterPreset);
  setCameraEffect(snapshot.cameraEffects.effectId, snapshot.cameraEffects.intensity);
}

// ============================================================================
// Locks
// ============================================================================

export function toggleRandomizerLock(key: RandomizerLockKey): void {
  state = {
    ...state,
    locks: {
      ...state.locks,
      [key]: !state.locks[key],
    },
  };
  emitChange();
}

export function setRandomizerLock(key: RandomizerLockKey, locked: boolean): void {
  if (state.locks[key] === locked) return;
  state = {
    ...state,
    locks: {
      ...state.locks,
      [key]: locked,
    },
  };
  emitChange();
}

export function lockAllRandomizerElements(): void {
  const next = { ...state.locks };
  for (const key of RANDOMIZER_LOCK_KEYS) {
    next[key] = true;
  }
  state = { ...state, locks: next };
  emitChange();
}

export function unlockAllRandomizerElements(): void {
  state = {
    ...state,
    locks: { ...DEFAULT_RANDOMIZER_LOCKS },
  };
  emitChange();
}

// ============================================================================
// Randomize Everything / Quick Create / Surprise Me
// ============================================================================

export function randomizeEverything(
  availablePhotos: readonly CapturedPhoto[],
  options?: {
    direction?: QuickCreateDirectionId;
    seed?: number;
    contentMode?: "merge" | "replace";
    label?: string;
  }
): { appliedThemeId: string | null } {
  const rng = createSeededRng(options?.seed);
  const direction = options?.direction ?? "surprise";
  const locks = state.locks;

  const beforeSnap = captureSnapshot(availablePhotos);
  const currentThemeId = getThemeStoreSnapshot().activeThemeId;

  // If theme is unlocked, pick a theme for the direction and apply unlocked aspects
  const chosenTheme = locks.theme
    ? null
    : selectThemeForDirection(direction, rng, currentThemeId);

  if (chosenTheme) {
    // Apply theme selectively respecting every lock!
    const preLayout = beforeSnap.layoutState;
    applyThemePack(chosenTheme.id, availablePhotos, {
      contentMode: options?.contentMode ?? "merge",
      applyLayout: !locks.layout,
      applyFilterToPhotos: !locks.filter,
      preserveCustomToneAdjustments: true,
    });

    // Enforce locks on sub-elements if any were locked
    if (locks.layout) {
      restoreLayoutSessionState(preLayout);
    }
    if (locks.background) {
      updateLayoutCustomization({
        backgroundColor: preLayout.customization.backgroundColor,
        paperTexture: preLayout.customization.paperTexture,
      });
    }
    if (locks.frames) {
      updateLayoutCustomization({
        borderEnabled: preLayout.customization.borderEnabled,
        borderWidth: preLayout.customization.borderWidth,
        borderColor: preLayout.customization.borderColor,
        cornerRadius: preLayout.customization.cornerRadius,
        globalShadow: preLayout.customization.globalShadow,
      });
    }
    if (locks.decorations) {
      setDecorationStyle(preLayout.customization.decoration);
    }
    if (locks.filter) {
      for (const photo of availablePhotos) {
        if (beforeSnap.photoEdits[photo.id]) {
          restorePhotoEditState(photo.id, beforeSnap.photoEdits[photo.id]);
        }
      }
      setCameraFilterPreset(beforeSnap.cameraEffects.filterPreset);
    }
    if (locks.stickers) {
      restoreStickersInScope({ kind: "composition" }, beforeSnap.compositionStickers);
    }
    if (locks.typography) {
      restoreTextLayersInScope({ kind: "composition" }, beforeSnap.compositionTextLayers);
    }

    // Ensure layout respects photoCount & group participant count when layout was unlocked
    const groupSnap = getGroupSessionSnapshot();
    if (!locks.layout && availablePhotos.length > 0 && !chosenTheme.freeformSlots?.length) {
      const compat = pickCompatibleLayout(availablePhotos.length, rng);
      const currentSnap = getLayoutSessionSnapshot();
      const targetSlots = groupSnap.enabled
        ? selectBestGroupLayoutForParticipants(
            groupSnap.participants.length,
            availablePhotos.length
          )
        : currentSnap.customization.layoutId === "six-collage" &&
            availablePhotos.length < 6
          ? compat.layoutId
          : currentSnap.customization.layoutId;
      if (targetSlots !== currentSnap.customization.layoutId) {
        selectLayout(targetSlots);
      }
    }
  } else {
    // Theme is locked — randomize unlocked individual elements directly
    for (const key of RANDOMIZER_LOCK_KEYS) {
      if (key !== "theme" && !locks[key]) {
        shuffleElementInternal(key, availablePhotos, rng, options?.contentMode ?? "merge");
      }
    }
  }

  const label =
    options?.label ??
    (chosenTheme ? `${chosenTheme.name}` : "Custom Mix");
  pushHistory(
    label,
    beforeSnap,
    chosenTheme?.id ?? currentThemeId,
    direction
  );

  return { appliedThemeId: chosenTheme?.id ?? currentThemeId };
}

export function quickCreate(
  direction: QuickCreateDirectionId,
  availablePhotos: readonly CapturedPhoto[],
  seed?: number
): { appliedThemeId: string | null } {
  return randomizeEverything(availablePhotos, {
    direction,
    seed,
    contentMode: "merge",
    label: `Quick Create: ${direction}`,
  });
}

export function surpriseMe(
  availablePhotos: readonly CapturedPhoto[],
  seed?: number
): { appliedThemeId: string | null } {
  return randomizeEverything(availablePhotos, {
    direction: "surprise",
    seed,
    contentMode: "merge",
    label: "Surprise Me",
  });
}

// ============================================================================
// Individual Element Shuffles
// ============================================================================

function shuffleElementInternal(
  element: RandomizerLockKey,
  availablePhotos: readonly CapturedPhoto[],
  rng: () => number,
  stickerTextMode: "merge" | "replace" = "replace"
): void {
  const layoutSnap = getLayoutSessionSnapshot();

  switch (element) {
    case "theme": {
      const theme = selectThemeForDirection(
        "surprise",
        rng,
        getThemeStoreSnapshot().activeThemeId
      );
      applyThemePack(theme.id, availablePhotos, {
        contentMode: "merge",
        applyLayout: !state.locks.layout,
        applyFilterToPhotos: !state.locks.filter,
        preserveCustomToneAdjustments: true,
      });
      break;
    }

    case "layout": {
      const next = pickCompatibleLayout(
        availablePhotos.length,
        rng,
        layoutSnap.customization.layoutId
      );
      selectLayout(next.layoutId);
      selectOrientation(next.orientation);
      setCustomCanvasAspect(next.aspectPreset);
      break;
    }

    case "filter": {
      const firstPhoto = availablePhotos[0];
      const currentPreset = firstPhoto
        ? getPhotoEditState(firstPhoto.id).preset
        : getCameraEffectsSnapshot().filterPreset;
      const nextPreset = pickRandomFilterPreset(rng, currentPreset);
      setCameraFilterPreset(nextPreset);
      for (const photo of availablePhotos) {
        const cur = getPhotoEditState(photo.id);
        if (!isDefaultAdjustments(cur.adjustments)) {
          restorePhotoEditState(photo.id, {
            ...cur,
            preset: nextPreset,
          });
        } else {
          applyPhotoFilterPreset(photo.id, nextPreset);
        }
      }
      break;
    }

    case "background": {
      const nextBg = pickCuratedBackground(
        rng,
        layoutSnap.customization.backgroundColor
      );
      updateLayoutCustomization({
        backgroundColor: nextBg.backgroundColor,
        borderColor: nextBg.borderColor,
        paperTexture: nextBg.paperTexture,
      });
      break;
    }

    case "frames": {
      const frame = pickRandomFrameTreatment(
        rng,
        layoutSnap.customization.borderWidth
      );
      updateLayoutCustomization({
        borderEnabled: frame.borderEnabled,
        borderWidth: frame.borderWidth,
        cornerRadius: frame.cornerRadius,
        globalShadow: frame.globalShadow,
      });
      if (layoutSnap.customization.mode === "playground") {
        for (const slot of layoutSnap.freeformSlots) {
          updateFreeformSlot(slot.id, {
            frameStyle: frame.frameStyle,
            shadowEnabled: frame.globalShadow,
          });
        }
      }
      break;
    }

    case "decorations": {
      const nextDec = pickRandomDecoration(
        rng,
        layoutSnap.customization.decoration
      );
      setDecorationStyle(nextDec);
      break;
    }

    case "stickers": {
      const scope = { kind: "composition" } as const;
      if (stickerTextMode === "replace") {
        clearStickersInScope(scope);
      }
      const picks = pickCoherentStickers(rng);
      for (const p of picks) {
        addStickerToScope(scope, p.stickerId, {
          x: p.x,
          y: p.y,
          scale: p.scale,
          rotation: p.rotation,
        });
      }
      break;
    }

    case "typography": {
      const scope = { kind: "composition" } as const;
      const existing = getTextLayersForScope(scope);
      const currentPresetId = existing[0]?.presetId ?? null;
      if (stickerTextMode === "replace") {
        clearTextLayersInScope(scope);
      }
      const nextText = pickReadableTypography(
        layoutSnap.customization.backgroundColor,
        rng,
        currentPresetId
      );
      const created = addTextLayerToScope(
        scope,
        nextText.presetId,
        nextText.text
      );
      updateTextLayer(scope, created.id, {
        x: nextText.x,
        y: nextText.y,
        scale: nextText.scale,
        rotation: nextText.rotation,
      });
      updateTextLayerStyle(scope, created.id, {
        color: nextText.colorOverride,
      });
      break;
    }
  }
}

export function shuffleSingleElement(
  element: RandomizerLockKey,
  availablePhotos: readonly CapturedPhoto[],
  seed?: number
): boolean {
  if (state.locks[element]) {
    return false;
  }
  const rng = createSeededRng(seed);
  const beforeSnap = captureSnapshot(availablePhotos);

  shuffleElementInternal(element, availablePhotos, rng, "replace");

  pushHistory(
    `Shuffle ${element}`,
    beforeSnap,
    getThemeStoreSnapshot().activeThemeId,
    state.lastDirection
  );
  return true;
}

// ============================================================================
// History Undo / Restore
// ============================================================================

export function undoLastRandomization(): boolean {
  const latest = state.history[0];
  if (!latest) {
    return false;
  }
  restoreSnapshot(latest.snapshot);
  state = {
    ...state,
    history: state.history.slice(1),
  };
  emitChange();
  return true;
}

export function restoreRandomizerHistoryEntry(entryId: string): boolean {
  const idx = state.history.findIndex((h) => h.id === entryId);
  if (idx === -1) {
    return false;
  }
  const entry = state.history[idx];
  restoreSnapshot(entry.snapshot);
  state = {
    ...state,
    history: state.history.slice(idx + 1),
  };
  emitChange();
  return true;
}

export function resetRandomizerStoreForTesting(): void {
  state = {
    locks: { ...DEFAULT_RANDOMIZER_LOCKS },
    history: [],
    lastDirection: null,
  };
  emitChange();
}
