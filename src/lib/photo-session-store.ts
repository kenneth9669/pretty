import { useSyncExternalStore } from "react";
import {
  replacePhotoIdInAssignments,
  resetSlotAssignments,
} from "@/lib/layout-session-store";
import {
  clearAllPhotoEdits,
  removePhotoEditRecord,
} from "@/lib/photo-edit-store";
import {
  clearAllPhotoStickerScopes,
  removePhotoStickerScope,
} from "@/lib/sticker-store";
import {
  clearAllPhotoTextScopes,
  removePhotoTextScope,
} from "@/lib/text-store";
import {
  DEFAULT_CAPTURE_SETTINGS,
  type CaptureSettings,
  type CapturedPhoto,
  type PhotoCount,
} from "@/types/photo-booth";

export interface PhotoSessionState {
  settings: CaptureSettings;
  slots: (CapturedPhoto | null)[];
  /**
   * True when the user explicitly chose a custom capture count in Booth Settings,
   * preventing pre-capture layout browsing from silently overwriting their choice.
   */
  isPhotoCountCustomized: boolean;
}

type Listener = () => void;

function createEmptySlots(count: PhotoCount): (CapturedPhoto | null)[] {
  return Array.from({ length: count }, () => null);
}

function revokePhotoUrl(photo: CapturedPhoto | null | undefined): void {
  if (photo?.objectUrl && typeof URL !== "undefined") {
    try {
      URL.revokeObjectURL(photo.objectUrl);
    } catch {
      // Ignore already-revoked URLs
    }
  }
}

let state: PhotoSessionState = {
  settings: { ...DEFAULT_CAPTURE_SETTINGS },
  slots: createEmptySlots(DEFAULT_CAPTURE_SETTINGS.photoCount),
  isPhotoCountCustomized: false,
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePhotoSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPhotoSessionSnapshot(): PhotoSessionState {
  return state;
}

const SERVER_SNAPSHOT: PhotoSessionState = {
  settings: DEFAULT_CAPTURE_SETTINGS,
  slots: createEmptySlots(DEFAULT_CAPTURE_SETTINGS.photoCount),
  isPhotoCountCustomized: false,
};

export function getPhotoSessionServerSnapshot(): PhotoSessionState {
  return SERVER_SNAPSHOT;
}

function resizeSlotsPreservingExisting(
  currentSlots: (CapturedPhoto | null)[],
  newLength: PhotoCount
): (CapturedPhoto | null)[] {
  if (newLength === currentSlots.length) {
    return currentSlots;
  }
  if (newLength < currentSlots.length) {
    for (let i = newLength; i < currentSlots.length; i += 1) {
      const removed = currentSlots[i];
      if (removed) {
        removePhotoEditRecord(removed.id);
        removePhotoStickerScope(removed.id);
        removePhotoTextScope(removed.id);
      }
      revokePhotoUrl(removed);
    }
    return currentSlots.slice(0, newLength);
  }
  return [
    ...currentSlots,
    ...Array.from({ length: newLength - currentSlots.length }, () => null),
  ];
}

export function updateSessionSettings(
  patch: Partial<CaptureSettings>,
  options?: { markPhotoCountCustomized?: boolean }
): void {
  const nextSettings: CaptureSettings = {
    ...state.settings,
    ...patch,
  };

  const nextSlots =
    patch.photoCount !== undefined
      ? resizeSlotsPreservingExisting(state.slots, patch.photoCount)
      : state.slots;

  const nextIsCustomized =
    options?.markPhotoCountCustomized !== undefined
      ? options.markPhotoCountCustomized
      : state.isPhotoCountCustomized;

  state = {
    settings: nextSettings,
    slots: nextSlots,
    isPhotoCountCustomized: nextIsCustomized,
  };
  emitChange();
}

/**
 * Synchronizes capture count to a newly selected layout's slot count ONLY when:
 * 1. No photos have been captured in the current session yet (never discards photos), and
 * 2. The user has not manually pinned a custom photo count in Booth Settings.
 * Returns true if the capture count was updated, false otherwise.
 */
export function syncCaptureCountWithLayout(layoutSlotCount: PhotoCount): boolean {
  const hasAnyCapturedPhoto = state.slots.some((slot) => slot !== null);
  if (hasAnyCapturedPhoto || state.isPhotoCountCustomized) {
    return false;
  }

  if (state.settings.photoCount === layoutSlotCount) {
    return true;
  }

  updateSessionSettings(
    { photoCount: layoutSlotCount },
    { markPhotoCountCustomized: false }
  );
  return true;
}

/**
 * Explicitly matches the capture count to the active layout's slot count when
 * requested by the user (only allowed when no photos would be discarded).
 */
export function matchCaptureCountToLayout(layoutSlotCount: PhotoCount): boolean {
  const hasAnyCapturedPhoto = state.slots.some((slot) => slot !== null);
  if (hasAnyCapturedPhoto) {
    return false;
  }

  updateSessionSettings(
    { photoCount: layoutSlotCount },
    { markPhotoCountCustomized: false }
  );
  return true;
}

export function setPhotoSlot(
  slotIndex: number,
  photo: CapturedPhoto
): void {
  if (slotIndex < 0 || slotIndex >= state.slots.length) {
    revokePhotoUrl(photo);
    return;
  }

  const existing = state.slots[slotIndex];
  if (existing && existing.id !== photo.id) {
    replacePhotoIdInAssignments(existing.id, photo.id);
    removePhotoEditRecord(existing.id);
    removePhotoStickerScope(existing.id);
    removePhotoTextScope(existing.id);
    revokePhotoUrl(existing);
  }

  const nextSlots = [...state.slots];
  nextSlots[slotIndex] = photo;

  state = {
    ...state,
    slots: nextSlots,
  };
  emitChange();
}

export function clearPhotoSlots(): void {
  for (const slot of state.slots) {
    revokePhotoUrl(slot);
  }

  resetSlotAssignments();
  clearAllPhotoEdits();
  clearAllPhotoStickerScopes();
  clearAllPhotoTextScopes();

  state = {
    ...state,
    slots: createEmptySlots(state.settings.photoCount),
  };
  emitChange();
}

export function usePhotoSessionStore(): PhotoSessionState {
  return useSyncExternalStore(
    subscribePhotoSession,
    getPhotoSessionSnapshot,
    getPhotoSessionServerSnapshot
  );
}
