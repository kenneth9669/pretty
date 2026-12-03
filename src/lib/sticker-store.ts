import { useSyncExternalStore } from "react";
import { sanitizePlacedSticker } from "@/lib/stickers/geometry";
import type {
  PlacedSticker,
  StickerLayerDirection,
  StickerTargetScope,
  UploadedStickerAsset,
} from "@/types/stickers";

const MAX_STICKER_UNDO_STEPS = 50;
const MAX_RECENT_STICKERS = 12;

export interface StickerHistoryEntry {
  past: PlacedSticker[][];
  present: PlacedSticker[];
  future: PlacedSticker[][];
  interactionBase: PlacedSticker[] | null;
}

export interface StickerStoreState {
  scopes: Record<string, StickerHistoryEntry>;
  selectedByScope: Record<string, string | null>;
  uploadedAssets: UploadedStickerAsset[];
  recentStickerIds: string[];
}

type Listener = () => void;

let state: StickerStoreState = {
  scopes: {},
  selectedByScope: {},
  uploadedAssets: [],
  recentStickerIds: [],
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeStickerStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getStickerStoreSnapshot(): StickerStoreState {
  return state;
}

const SERVER_SNAPSHOT: StickerStoreState = {
  scopes: {},
  selectedByScope: {},
  uploadedAssets: [],
  recentStickerIds: [],
};

export function getStickerStoreServerSnapshot(): StickerStoreState {
  return SERVER_SNAPSHOT;
}

export function getStickerScopeKey(scope: StickerTargetScope): string {
  return scope.kind === "composition" ? "composition" : `photo:${scope.photoId}`;
}

function createPlacedId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `stk-${crypto.randomUUID()}`;
  }
  return `stk-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneStickerList(list: readonly PlacedSticker[]): PlacedSticker[] {
  return list.map((item) => ({ ...item }));
}

function areStickerListsEqual(
  a: readonly PlacedSticker[],
  b: readonly PlacedSticker[]
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const sa = a[i];
    const sb = b[i];
    if (
      sa.id !== sb.id ||
      sa.stickerId !== sb.stickerId ||
      sa.flipX !== sb.flipX ||
      Math.abs(sa.x - sb.x) > 0.0002 ||
      Math.abs(sa.y - sb.y) > 0.0002 ||
      Math.abs(sa.scale - sb.scale) > 0.0005 ||
      Math.abs(sa.rotation - sb.rotation) > 0.05
    ) {
      return false;
    }
  }
  return true;
}

function getOrCreateScopeEntry(scopeKey: string): StickerHistoryEntry {
  return (
    state.scopes[scopeKey] ?? {
      past: [],
      present: [],
      future: [],
      interactionBase: null,
    }
  );
}

function pushPast(
  past: readonly PlacedSticker[][],
  snapshot: readonly PlacedSticker[]
): PlacedSticker[][] {
  const next = [...past, cloneStickerList(snapshot)];
  if (next.length > MAX_STICKER_UNDO_STEPS) {
    return next.slice(next.length - MAX_STICKER_UNDO_STEPS);
  }
  return next;
}

function settleInteractionIfNeeded(
  entry: StickerHistoryEntry
): StickerHistoryEntry {
  if (!entry.interactionBase) {
    return entry;
  }
  if (areStickerListsEqual(entry.interactionBase, entry.present)) {
    return {
      ...entry,
      interactionBase: null,
    };
  }
  return {
    past: pushPast(entry.past, entry.interactionBase),
    present: entry.present,
    future: [],
    interactionBase: null,
  };
}

function recordRecentSticker(stickerId: string): string[] {
  const filtered = state.recentStickerIds.filter((id) => id !== stickerId);
  return [stickerId, ...filtered].slice(0, MAX_RECENT_STICKERS);
}

const EMPTY_STICKERS: readonly PlacedSticker[] = [];

export function getPlacedStickersForScope(
  scope: StickerTargetScope
): readonly PlacedSticker[] {
  const key = getStickerScopeKey(scope);
  return state.scopes[key]?.present ?? EMPTY_STICKERS;
}

export function getSelectedStickerIdForScope(
  scope: StickerTargetScope
): string | null {
  const key = getStickerScopeKey(scope);
  return state.selectedByScope[key] ?? null;
}

export function selectPlacedSticker(
  scope: StickerTargetScope,
  placedId: string | null
): void {
  const key = getStickerScopeKey(scope);
  if ((state.selectedByScope[key] ?? null) === placedId) {
    return;
  }
  state = {
    ...state,
    selectedByScope: {
      ...state.selectedByScope,
      [key]: placedId,
    },
  };
  emitChange();
}

export function canUndoStickers(scope: StickerTargetScope): boolean {
  const entry = state.scopes[getStickerScopeKey(scope)];
  if (!entry) {
    return false;
  }
  if (
    entry.interactionBase &&
    !areStickerListsEqual(entry.interactionBase, entry.present)
  ) {
    return true;
  }
  return entry.past.length > 0;
}

export function canRedoStickers(scope: StickerTargetScope): boolean {
  const entry = state.scopes[getStickerScopeKey(scope)];
  if (!entry) {
    return false;
  }
  return entry.future.length > 0;
}

export function beginStickerInteraction(scope: StickerTargetScope): void {
  const key = getStickerScopeKey(scope);
  const current = getOrCreateScopeEntry(key);
  if (current.interactionBase !== null) {
    return;
  }
  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        ...current,
        interactionBase: cloneStickerList(current.present),
      },
    },
  };
  emitChange();
}

export function commitStickerInteraction(scope: StickerTargetScope): void {
  const key = getStickerScopeKey(scope);
  const current = state.scopes[key];
  if (!current || current.interactionBase === null) {
    return;
  }
  const settled = settleInteractionIfNeeded(current);
  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: settled,
    },
  };
  emitChange();
}

export function addStickerToScope(
  scope: StickerTargetScope,
  stickerId: string,
  initialPlacement?: Partial<
    Pick<PlacedSticker, "x" | "y" | "scale" | "rotation" | "flipX">
  >
): PlacedSticker {
  const key = getStickerScopeKey(scope);
  const settled = settleInteractionIfNeeded(getOrCreateScopeEntry(key));

  // Slight cascading offset when adding multiple stickers so they don't stack invisibly
  const countOffset = (settled.present.length % 5) * 0.035 - 0.07;

  const placed = sanitizePlacedSticker({
    id: createPlacedId(),
    stickerId,
    x: initialPlacement?.x ?? 0.5 + countOffset,
    y: initialPlacement?.y ?? 0.5 + countOffset,
    scale: initialPlacement?.scale ?? 1,
    rotation: initialPlacement?.rotation ?? 0,
    flipX: initialPlacement?.flipX ?? false,
  });

  const nextPresent = [...settled.present, placed];

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: placed.id,
    },
    recentStickerIds: recordRecentSticker(stickerId),
  };
  emitChange();
  return placed;
}

export function updatePlacedSticker(
  scope: StickerTargetScope,
  placedId: string,
  patch: Partial<
    Pick<PlacedSticker, "x" | "y" | "scale" | "rotation" | "flipX">
  >,
  options?: { transient?: boolean }
): void {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return;
  }

  const targetIndex = raw.present.findIndex((item) => item.id === placedId);
  if (targetIndex === -1) {
    return;
  }

  const updatedItem = sanitizePlacedSticker({
    ...raw.present[targetIndex],
    ...patch,
  });

  const nextPresent = [...raw.present];
  nextPresent[targetIndex] = updatedItem;

  if (options?.transient || raw.interactionBase !== null) {
    const base = raw.interactionBase ?? cloneStickerList(raw.present);
    if (
      areStickerListsEqual(raw.present, nextPresent) &&
      raw.interactionBase !== null
    ) {
      return;
    }
    state = {
      ...state,
      scopes: {
        ...state.scopes,
        [key]: {
          ...raw,
          present: nextPresent,
          interactionBase: base,
          future: [],
        },
      },
    };
    emitChange();
    return;
  }

  const settled = settleInteractionIfNeeded(raw);
  if (areStickerListsEqual(settled.present, nextPresent)) {
    return;
  }

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
  };
  emitChange();
}

export function duplicatePlacedSticker(
  scope: StickerTargetScope,
  placedId: string
): PlacedSticker | null {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return null;
  }
  const settled = settleInteractionIfNeeded(raw);
  const source = settled.present.find((item) => item.id === placedId);
  if (!source) {
    return null;
  }

  const copy = sanitizePlacedSticker({
    ...source,
    id: createPlacedId(),
    x: Math.min(0.92, source.x + 0.05),
    y: Math.min(0.92, source.y + 0.05),
  });

  const nextPresent = [...settled.present, copy];
  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: copy.id,
    },
  };
  emitChange();
  return copy;
}

export function deletePlacedSticker(
  scope: StickerTargetScope,
  placedId: string
): boolean {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return false;
  }
  const settled = settleInteractionIfNeeded(raw);
  if (!settled.present.some((item) => item.id === placedId)) {
    return false;
  }

  const nextPresent = settled.present.filter((item) => item.id !== placedId);
  const nextSelected =
    state.selectedByScope[key] === placedId
      ? null
      : (state.selectedByScope[key] ?? null);

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: nextSelected,
    },
  };
  emitChange();
  return true;
}

export function reorderPlacedSticker(
  scope: StickerTargetScope,
  placedId: string,
  direction: StickerLayerDirection
): boolean {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return false;
  }
  const settled = settleInteractionIfNeeded(raw);
  const index = settled.present.findIndex((item) => item.id === placedId);
  if (index === -1) {
    return false;
  }

  const last = settled.present.length - 1;
  let targetIndex = index;
  if (direction === "forward") {
    targetIndex = Math.min(last, index + 1);
  } else if (direction === "backward") {
    targetIndex = Math.max(0, index - 1);
  } else if (direction === "front") {
    targetIndex = last;
  } else if (direction === "back") {
    targetIndex = 0;
  }

  if (targetIndex === index) {
    return false;
  }

  const nextPresent = [...settled.present];
  const [moved] = nextPresent.splice(index, 1);
  nextPresent.splice(targetIndex, 0, moved);

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
  };
  emitChange();
  return true;
}

export function clearStickersInScope(scope: StickerTargetScope): void {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return;
  }
  const settled = settleInteractionIfNeeded(raw);
  if (settled.present.length === 0) {
    return;
  }

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: [],
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: null,
    },
  };
  emitChange();
}

export function restoreStickersInScope(
  scope: StickerTargetScope,
  stickers: readonly PlacedSticker[]
): void {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key] ?? {
    past: [],
    present: [],
    future: [],
    interactionBase: null,
  };
  const settled = settleInteractionIfNeeded(raw);
  const nextPresent = stickers.map((s) => sanitizePlacedSticker({ ...s }));

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: null,
    },
  };
  emitChange();
}

export function undoStickers(scope: StickerTargetScope): boolean {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) {
    return false;
  }
  const settled = settleInteractionIfNeeded(raw);
  if (settled.past.length === 0) {
    return false;
  }

  const nextPast = settled.past.slice(0, -1);
  const restored = settled.past[settled.past.length - 1];
  const nextFuture = [cloneStickerList(settled.present), ...settled.future];

  const currentSel = state.selectedByScope[key] ?? null;
  const keepSel =
    currentSel && restored.some((item) => item.id === currentSel)
      ? currentSel
      : null;

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: nextPast,
        present: cloneStickerList(restored),
        future: nextFuture,
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: keepSel,
    },
  };
  emitChange();
  return true;
}

export function redoStickers(scope: StickerTargetScope): boolean {
  const key = getStickerScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw || raw.future.length === 0) {
    return false;
  }

  const [nextState, ...remainingFuture] = raw.future;
  const nextPast = pushPast(raw.past, raw.present);

  const currentSel = state.selectedByScope[key] ?? null;
  const keepSel =
    currentSel && nextState.some((item) => item.id === currentSel)
      ? currentSel
      : null;

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: nextPast,
        present: cloneStickerList(nextState),
        future: remainingFuture,
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: keepSel,
    },
  };
  emitChange();
  return true;
}

export function registerUploadedStickerAsset(
  asset: UploadedStickerAsset
): void {
  state = {
    ...state,
    uploadedAssets: [asset, ...state.uploadedAssets],
    recentStickerIds: recordRecentSticker(asset.id),
  };
  emitChange();
}

export function removeUploadedStickerAsset(assetId: string): boolean {
  const target = state.uploadedAssets.find((item) => item.id === assetId);
  if (!target) {
    return false;
  }

  if (target.objectUrl && typeof URL !== "undefined") {
    try {
      URL.revokeObjectURL(target.objectUrl);
    } catch {
      // Ignore already-revoked object URLs
    }
  }

  const nextScopes: Record<string, StickerHistoryEntry> = {};
  for (const [scopeKey, entry] of Object.entries(state.scopes)) {
    nextScopes[scopeKey] = {
      past: entry.past.map((snap) =>
        snap.filter((stk) => stk.stickerId !== assetId)
      ),
      present: entry.present.filter((stk) => stk.stickerId !== assetId),
      future: entry.future.map((snap) =>
        snap.filter((stk) => stk.stickerId !== assetId)
      ),
      interactionBase: entry.interactionBase
        ? entry.interactionBase.filter((stk) => stk.stickerId !== assetId)
        : null,
    };
  }

  const nextSelected: Record<string, string | null> = {};
  for (const [scopeKey, selId] of Object.entries(state.selectedByScope)) {
    const scopePresent = nextScopes[scopeKey]?.present ?? [];
    nextSelected[scopeKey] =
      selId && scopePresent.some((s) => s.id === selId) ? selId : null;
  }

  state = {
    scopes: nextScopes,
    selectedByScope: nextSelected,
    uploadedAssets: state.uploadedAssets.filter((item) => item.id !== assetId),
    recentStickerIds: state.recentStickerIds.filter((id) => id !== assetId),
  };
  emitChange();
  return true;
}

export function removePhotoStickerScope(photoId: string): void {
  const key = `photo:${photoId}`;
  if (!(key in state.scopes) && !(key in state.selectedByScope)) {
    return;
  }
  const nextScopes = { ...state.scopes };
  const nextSelected = { ...state.selectedByScope };
  delete nextScopes[key];
  delete nextSelected[key];
  state = {
    ...state,
    scopes: nextScopes,
    selectedByScope: nextSelected,
  };
  emitChange();
}

/**
 * Clears per-photo sticker records when captured photos are cleared, while
 * keeping uploaded custom PNG assets and composition stickers available unless explicitly reset.
 */
export function clearAllPhotoStickerScopes(): void {
  const nextScopes: Record<string, StickerHistoryEntry> = {};
  const nextSelected: Record<string, string | null> = {};

  if (state.scopes.composition) {
    nextScopes.composition = state.scopes.composition;
  }
  if (state.selectedByScope.composition) {
    nextSelected.composition = state.selectedByScope.composition;
  }

  state = {
    ...state,
    scopes: nextScopes,
    selectedByScope: nextSelected,
  };
  emitChange();
}

export function resetAllStickerStateForTesting(): void {
  for (const asset of state.uploadedAssets) {
    if (asset.objectUrl && typeof URL !== "undefined") {
      try {
        URL.revokeObjectURL(asset.objectUrl);
      } catch {
        // ignore
      }
    }
  }
  state = {
    scopes: {},
    selectedByScope: {},
    uploadedAssets: [],
    recentStickerIds: [],
  };
  emitChange();
}

export function useStickerStore(): StickerStoreState {
  return useSyncExternalStore(
    subscribeStickerStore,
    getStickerStoreSnapshot,
    getStickerStoreServerSnapshot
  );
}
