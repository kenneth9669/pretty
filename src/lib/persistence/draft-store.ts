import { useSyncExternalStore } from "react";
import {
  deleteCreation,
  loadCreationById,
  saveCreationRecord,
} from "@/lib/persistence/creations-repository";
import { isQuotaExceededError } from "@/lib/persistence/db";
import {
  computeSessionFingerprint,
  generateCreationThumbnailDataUrl,
  hydrateCreationIntoStores,
  serializeCurrentSession,
} from "@/lib/persistence/serializer";
import { getPhotoSessionSnapshot } from "@/lib/photo-session-store";
import {
  ACTIVE_DRAFT_ID,
  DEFAULT_CREATION_NAME,
  type CreationListItem,
  type SaveStatus,
} from "@/types/persistence";

const AUTO_DRAFT_DEBOUNCE_MS = 1200;

export interface DraftStoreState {
  activeCreationId: string | null;
  activeCreationName: string;
  activeCreatedAt: number | null;
  draftStatus: SaveStatus;
  lastSavedAt: number | null;
  errorMessage: string | null;
  isQuotaError: boolean;
}

type Listener = () => void;

let state: DraftStoreState = {
  activeCreationId: null,
  activeCreationName: DEFAULT_CREATION_NAME,
  activeCreatedAt: null,
  draftStatus: "idle",
  lastSavedAt: null,
  errorMessage: null,
  isQuotaError: false,
};

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastSavedFingerprint: string | null = null;
let inFlightSavePromise: Promise<boolean> | null = null;

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeDraftStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDraftStoreSnapshot(): DraftStoreState {
  return state;
}

const SERVER_SNAPSHOT: DraftStoreState = {
  activeCreationId: null,
  activeCreationName: DEFAULT_CREATION_NAME,
  activeCreatedAt: null,
  draftStatus: "idle",
  lastSavedAt: null,
  errorMessage: null,
  isQuotaError: false,
};

export function getDraftStoreServerSnapshot(): DraftStoreState {
  return SERVER_SNAPSHOT;
}

export function useDraftStore(): DraftStoreState {
  return useSyncExternalStore(
    subscribeDraftStore,
    getDraftStoreSnapshot,
    getDraftStoreServerSnapshot
  );
}

function createSavedCreationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `creation-${crypto.randomUUID()}`;
  }
  return `creation-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function setActiveCreationName(name: string): void {
  state = {
    ...state,
    activeCreationName: name,
  };
  emitChange();
}

export function clearAutoDraftTimer(): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

async function performDraftWrite(force: boolean): Promise<boolean> {
  const hasPhotos = getPhotoSessionSnapshot().slots.some((s) => s !== null);
  if (!hasPhotos) {
    return false;
  }

  const fingerprint = computeSessionFingerprint();
  if (!force && fingerprint === lastSavedFingerprint) {
    return false;
  }

  state = {
    ...state,
    draftStatus: "saving",
    errorMessage: null,
    isQuotaError: false,
  };
  emitChange();

  try {
    const now = Date.now();
    const targetId = state.activeCreationId ?? ACTIVE_DRAFT_ID;
    const isDraft = state.activeCreationId === null;
    const thumbnailDataUrl = await generateCreationThumbnailDataUrl();

    const { record, assets } = serializeCurrentSession({
      id: targetId,
      isDraft,
      name: isDraft
        ? "Working Draft"
        : state.activeCreationName || DEFAULT_CREATION_NAME,
      createdAt: state.activeCreatedAt ?? now,
      updatedAt: now,
      thumbnailDataUrl,
    });

    await saveCreationRecord(record, assets);
    lastSavedFingerprint = fingerprint;
    state = {
      ...state,
      activeCreatedAt: record.createdAt,
      draftStatus: "saved",
      lastSavedAt: now,
      errorMessage: null,
      isQuotaError: false,
    };
    emitChange();
    return true;
  } catch (err) {
    const quotaErr = isQuotaExceededError(err);
    state = {
      ...state,
      draftStatus: "error",
      errorMessage: quotaErr
        ? "Browser storage quota is full. Delete older saved creations to free space."
        : err instanceof Error
          ? err.message
          : "Failed to save draft locally.",
      isQuotaError: quotaErr,
    };
    emitChange();
    return false;
  }
}

export function scheduleAutoDraftSave(
  delayMs: number = AUTO_DRAFT_DEBOUNCE_MS
): void {
  const hasPhotos = getPhotoSessionSnapshot().slots.some((s) => s !== null);
  if (!hasPhotos) {
    return;
  }
  clearAutoDraftTimer();
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    inFlightSavePromise = performDraftWrite(false);
    void inFlightSavePromise;
  }, delayMs);
}

export async function flushAutoDraftNow(): Promise<boolean> {
  clearAutoDraftTimer();
  if (inFlightSavePromise) {
    await inFlightSavePromise;
  }
  return performDraftWrite(false);
}

export async function retryDraftSave(): Promise<boolean> {
  clearAutoDraftTimer();
  return performDraftWrite(true);
}

/**
 * Manually saves the current composition as a named creation in IndexedDB.
 * Updates the active saved creation unless `saveAsCopy` is true or no saved
 * creation is active yet.
 */
export async function saveCreationManually(
  name?: string,
  options?: { saveAsCopy?: boolean }
): Promise<CreationListItem | null> {
  clearAutoDraftTimer();
  const hasPhotos = getPhotoSessionSnapshot().slots.some((s) => s !== null);
  if (!hasPhotos) {
    state = {
      ...state,
      draftStatus: "error",
      errorMessage: "Capture at least one photo before saving a creation.",
      isQuotaError: false,
    };
    emitChange();
    return null;
  }

  state = {
    ...state,
    draftStatus: "saving",
    errorMessage: null,
    isQuotaError: false,
  };
  emitChange();

  try {
    const now = Date.now();
    const saveAsCopy = options?.saveAsCopy ?? false;
    const isNew = saveAsCopy || state.activeCreationId === null;
    const creationId = isNew
      ? createSavedCreationId()
      : state.activeCreationId!;
    const resolvedName =
      name?.trim() ||
      (saveAsCopy && state.activeCreationId
        ? `Copy of ${state.activeCreationName || DEFAULT_CREATION_NAME}`
        : state.activeCreationName || DEFAULT_CREATION_NAME);

    const createdAt = isNew ? now : (state.activeCreatedAt ?? now);
    const thumbnailDataUrl = await generateCreationThumbnailDataUrl();

    const { record, assets } = serializeCurrentSession({
      id: creationId,
      isDraft: false,
      name: resolvedName,
      createdAt,
      updatedAt: now,
      thumbnailDataUrl,
    });

    await saveCreationRecord(record, assets);
    lastSavedFingerprint = computeSessionFingerprint();

    state = {
      activeCreationId: creationId,
      activeCreationName: record.name,
      activeCreatedAt: createdAt,
      draftStatus: "saved",
      lastSavedAt: now,
      errorMessage: null,
      isQuotaError: false,
    };
    emitChange();

    return {
      id: record.id,
      isDraft: false,
      name: record.name,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      photoCount: record.photoCount,
      layoutSummary: record.layoutSummary,
      themeId: record.themeId,
      thumbnailDataUrl: record.thumbnailDataUrl,
    };
  } catch (err) {
    const quotaErr = isQuotaExceededError(err);
    state = {
      ...state,
      draftStatus: "error",
      errorMessage: quotaErr
        ? "Browser storage quota is full. Free up space in Saved Creations and try again."
        : err instanceof Error
          ? err.message
          : "Failed to save creation locally.",
      isQuotaError: quotaErr,
    };
    emitChange();
    return null;
  }
}

/**
 * Loads a saved creation or working draft from IndexedDB and hydrates all
 * runtime stores cleanly without merging stale data.
 */
export async function openCreationFromStorage(id: string): Promise<boolean> {
  clearAutoDraftTimer();
  const loaded = await loadCreationById(id);
  if (!loaded) {
    return false;
  }

  hydrateCreationIntoStores(loaded.record, loaded.assets);
  lastSavedFingerprint = computeSessionFingerprint();

  state = {
    activeCreationId: loaded.record.isDraft ? null : loaded.record.id,
    activeCreationName: loaded.record.isDraft
      ? DEFAULT_CREATION_NAME
      : loaded.record.name,
    activeCreatedAt: loaded.record.createdAt,
    draftStatus: "saved",
    lastSavedAt: loaded.record.updatedAt,
    errorMessage: null,
    isQuotaError: false,
  };
  emitChange();
  return true;
}

export function clearWorkingDraftSession(): void {
  clearAutoDraftTimer();
  lastSavedFingerprint = null;
  inFlightSavePromise = null;
  state = {
    activeCreationId: null,
    activeCreationName: DEFAULT_CREATION_NAME,
    activeCreatedAt: null,
    draftStatus: "idle",
    lastSavedAt: null,
    errorMessage: null,
    isQuotaError: false,
  };
  emitChange();

  if (typeof indexedDB !== "undefined") {
    void deleteCreation(ACTIVE_DRAFT_ID).catch(() => {});
  }
}

export function resetDraftStoreForTesting(): void {
  clearAutoDraftTimer();
  lastSavedFingerprint = null;
  inFlightSavePromise = null;
  state = {
    activeCreationId: null,
    activeCreationName: DEFAULT_CREATION_NAME,
    activeCreatedAt: null,
    draftStatus: "idle",
    lastSavedAt: null,
    errorMessage: null,
    isQuotaError: false,
  };
  emitChange();
}
