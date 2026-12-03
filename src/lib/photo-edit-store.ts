import { useSyncExternalStore } from "react";
import {
  getCameraEffectDefinition,
  sanitizeEffectIntensity,
} from "@/lib/effects/pixel-effects";
import {
  arePhotoEditsEqual,
  clonePhotoEditState,
  getFilterPresetDefinition,
  isDefaultPhotoEdit,
  sanitizeCropSettings,
  sanitizeToneAdjustments,
} from "@/lib/photo-edit-engine";
import { EFFECT_INTENSITY_LIMITS, type CameraEffectId } from "@/types/effects";
import {
  DEFAULT_CROP_SETTINGS,
  DEFAULT_PHOTO_EDIT_STATE,
  DEFAULT_TONE_ADJUSTMENTS,
  type FilterPresetId,
  type PhotoCropSettings,
  type PhotoEditState,
  type PhotoToneAdjustments,
} from "@/types/photo-edit";

const MAX_UNDO_STEPS = 50;

export interface PhotoEditRecord {
  past: PhotoEditState[];
  present: PhotoEditState;
  future: PhotoEditState[];
  interactionBase: PhotoEditState | null;
}

export interface PhotoEditStoreState {
  records: Record<string, PhotoEditRecord>;
}

type Listener = () => void;

let state: PhotoEditStoreState = {
  records: {},
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePhotoEditStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPhotoEditStoreSnapshot(): PhotoEditStoreState {
  return state;
}

const SERVER_SNAPSHOT: PhotoEditStoreState = {
  records: {},
};

export function getPhotoEditStoreServerSnapshot(): PhotoEditStoreState {
  return SERVER_SNAPSHOT;
}

function getOrCreateRecord(photoId: string): PhotoEditRecord {
  const existing = state.records[photoId];
  if (existing) {
    return existing;
  }
  return {
    past: [],
    present: clonePhotoEditState(DEFAULT_PHOTO_EDIT_STATE),
    future: [],
    interactionBase: null,
  };
}

function pushPast(
  past: readonly PhotoEditState[],
  entry: PhotoEditState
): PhotoEditState[] {
  const next = [...past, clonePhotoEditState(entry)];
  if (next.length > MAX_UNDO_STEPS) {
    return next.slice(next.length - MAX_UNDO_STEPS);
  }
  return next;
}

function commitPendingBaseIfNeeded(record: PhotoEditRecord): PhotoEditRecord {
  if (!record.interactionBase) {
    return record;
  }
  if (arePhotoEditsEqual(record.interactionBase, record.present)) {
    return {
      ...record,
      interactionBase: null,
    };
  }
  return {
    past: pushPast(record.past, record.interactionBase),
    present: record.present,
    future: [],
    interactionBase: null,
  };
}

function writeRecord(photoId: string, nextRecord: PhotoEditRecord): void {
  state = {
    records: {
      ...state.records,
      [photoId]: nextRecord,
    },
  };
  emitChange();
}

export function getPhotoEditState(photoId: string): PhotoEditState {
  return state.records[photoId]?.present ?? DEFAULT_PHOTO_EDIT_STATE;
}

export function hasActivePhotoEdits(photoId: string): boolean {
  const record = state.records[photoId];
  if (!record) {
    return false;
  }
  return !isDefaultPhotoEdit(record.present);
}

export function canUndoPhotoEdit(photoId: string): boolean {
  const record = state.records[photoId];
  if (!record) {
    return false;
  }
  if (
    record.interactionBase &&
    !arePhotoEditsEqual(record.interactionBase, record.present)
  ) {
    return true;
  }
  return record.past.length > 0;
}

export function canRedoPhotoEdit(photoId: string): boolean {
  const record = state.records[photoId];
  if (!record) {
    return false;
  }
  return record.future.length > 0;
}

/**
 * Starts a continuous gesture (slider drag or canvas pan) so intermediate
 * frames update live without flooding Undo history.
 */
export function beginPhotoEditInteraction(photoId: string): void {
  if (!photoId) {
    return;
  }
  const current = getOrCreateRecord(photoId);
  if (current.interactionBase !== null) {
    return;
  }
  writeRecord(photoId, {
    ...current,
    interactionBase: clonePhotoEditState(current.present),
  });
}

/**
 * Finalizes a continuous gesture into a single Undo step if the state changed.
 */
export function commitPhotoEditInteraction(photoId: string): void {
  if (!photoId) {
    return;
  }
  const current = state.records[photoId];
  if (!current || current.interactionBase === null) {
    return;
  }
  const committed = commitPendingBaseIfNeeded(current);
  writeRecord(photoId, committed);
}

function updatePhotoState(
  photoId: string,
  computeNext: (current: PhotoEditState) => PhotoEditState,
  options?: { transient?: boolean }
): void {
  if (!photoId) {
    return;
  }
  const rawRecord = getOrCreateRecord(photoId);
  const nextPresent = computeNext(rawRecord.present);

  if (options?.transient || rawRecord.interactionBase !== null) {
    const base =
      rawRecord.interactionBase ?? clonePhotoEditState(rawRecord.present);
    if (
      arePhotoEditsEqual(rawRecord.present, nextPresent) &&
      rawRecord.interactionBase !== null
    ) {
      return;
    }
    writeRecord(photoId, {
      ...rawRecord,
      present: nextPresent,
      interactionBase: base,
      future: [],
    });
    return;
  }

  const settled = commitPendingBaseIfNeeded(rawRecord);
  if (arePhotoEditsEqual(settled.present, nextPresent)) {
    return;
  }

  writeRecord(photoId, {
    past: pushPast(settled.past, settled.present),
    present: nextPresent,
    future: [],
    interactionBase: null,
  });
}

export function applyPhotoFilterPreset(
  photoId: string,
  presetId: FilterPresetId
): void {
  if (!photoId) {
    return;
  }
  const settled = commitPendingBaseIfNeeded(getOrCreateRecord(photoId));
  const presetDef = getFilterPresetDefinition(presetId);

  const nextPresent: PhotoEditState = {
    preset: presetId,
    adjustments: sanitizeToneAdjustments({ ...presetDef.defaultAdjustments }),
    crop: { ...settled.present.crop },
    effectId: settled.present.effectId ?? "none",
    effectIntensity: sanitizeEffectIntensity(
      settled.present.effectIntensity ?? EFFECT_INTENSITY_LIMITS.default
    ),
  };

  if (arePhotoEditsEqual(settled.present, nextPresent)) {
    if (state.records[photoId]?.interactionBase !== null) {
      writeRecord(photoId, settled);
    }
    return;
  }

  writeRecord(photoId, {
    past: pushPast(settled.past, settled.present),
    present: nextPresent,
    future: [],
    interactionBase: null,
  });
}

export function setPhotoEffect(
  photoId: string,
  effectId: CameraEffectId,
  intensity?: number,
  options?: { transient?: boolean }
): void {
  updatePhotoState(
    photoId,
    (current) => {
      const def = getCameraEffectDefinition(effectId);
      const nextIntensity =
        effectId === "none"
          ? EFFECT_INTENSITY_LIMITS.default
          : sanitizeEffectIntensity(
              intensity ??
                (current.effectId === effectId
                  ? current.effectIntensity
                  : def.defaultIntensity)
            );
      return {
        ...current,
        effectId,
        effectIntensity: nextIntensity,
      };
    },
    options
  );
}

export function setPhotoEffectIntensity(
  photoId: string,
  intensity: number,
  options?: { transient?: boolean }
): void {
  updatePhotoState(
    photoId,
    (current) => ({
      ...current,
      effectIntensity: sanitizeEffectIntensity(intensity),
    }),
    options
  );
}

/**
 * Attaches the active live camera filter preset and effect to a newly captured
 * photo non-destructively (the underlying captured PNG Blob remains untouched).
 * Does not push an undo step so the captured look is the photo's initial state.
 */
export function applyInitialPhotoFilterAndEffect(
  photoId: string,
  presetId: FilterPresetId,
  effectId: CameraEffectId,
  effectIntensity: number
): void {
  if (!photoId) {
    return;
  }
  const presetDef = getFilterPresetDefinition(presetId);
  const initialPresent: PhotoEditState = {
    preset: presetId,
    adjustments: sanitizeToneAdjustments({ ...presetDef.defaultAdjustments }),
    crop: { ...DEFAULT_CROP_SETTINGS },
    effectId,
    effectIntensity:
      effectId === "none"
        ? EFFECT_INTENSITY_LIMITS.default
        : sanitizeEffectIntensity(effectIntensity),
  };

  if (isDefaultPhotoEdit(initialPresent)) {
    return;
  }

  writeRecord(photoId, {
    past: [],
    present: initialPresent,
    future: [],
    interactionBase: null,
  });
}

export function setPhotoToneAdjustment(
  photoId: string,
  key: keyof PhotoToneAdjustments,
  value: number,
  options?: { transient?: boolean }
): void {
  updatePhotoState(
    photoId,
    (current) => ({
      ...current,
      adjustments: sanitizeToneAdjustments({
        ...current.adjustments,
        [key]: value,
      }),
    }),
    options
  );
}

export function resetSinglePhotoAdjustment(
  photoId: string,
  key: keyof PhotoToneAdjustments
): void {
  if (!photoId) {
    return;
  }
  commitPhotoEditInteraction(photoId);
  setPhotoToneAdjustment(photoId, key, DEFAULT_TONE_ADJUSTMENTS[key], {
    transient: false,
  });
}

export function setPhotoCrop(
  photoId: string,
  patch: Partial<PhotoCropSettings>,
  options?: { transient?: boolean }
): void {
  updatePhotoState(
    photoId,
    (current) => ({
      ...current,
      crop: sanitizeCropSettings({
        ...current.crop,
        ...patch,
      }),
    }),
    options
  );
}

export function resetPhotoCrop(photoId: string): void {
  if (!photoId) {
    return;
  }
  commitPhotoEditInteraction(photoId);
  updatePhotoState(
    photoId,
    (current) => ({
      ...current,
      crop: { ...DEFAULT_CROP_SETTINGS },
    }),
    { transient: false }
  );
}

export function resetAllPhotoEdits(photoId: string): void {
  if (!photoId) {
    return;
  }
  const settled = commitPendingBaseIfNeeded(getOrCreateRecord(photoId));
  const resetTarget = clonePhotoEditState(DEFAULT_PHOTO_EDIT_STATE);

  if (arePhotoEditsEqual(settled.present, resetTarget)) {
    if (state.records[photoId]?.interactionBase !== null) {
      writeRecord(photoId, settled);
    }
    return;
  }

  writeRecord(photoId, {
    past: pushPast(settled.past, settled.present),
    present: resetTarget,
    future: [],
    interactionBase: null,
  });
}

export function restorePhotoEditState(
  photoId: string,
  targetEdit: PhotoEditState
): void {
  if (!photoId) {
    return;
  }
  const settled = commitPendingBaseIfNeeded(getOrCreateRecord(photoId));
  const nextPresent = clonePhotoEditState(targetEdit);

  if (arePhotoEditsEqual(settled.present, nextPresent)) {
    return;
  }

  writeRecord(photoId, {
    past: pushPast(settled.past, settled.present),
    present: nextPresent,
    future: [],
    interactionBase: null,
  });
}

export function undoPhotoEdit(photoId: string): boolean {
  if (!photoId) {
    return false;
  }
  const raw = state.records[photoId];
  if (!raw) {
    return false;
  }

  const settled = commitPendingBaseIfNeeded(raw);
  if (settled.past.length === 0) {
    return false;
  }

  const nextPast = settled.past.slice(0, -1);
  const previousState = settled.past[settled.past.length - 1];
  const nextFuture = [clonePhotoEditState(settled.present), ...settled.future];

  writeRecord(photoId, {
    past: nextPast,
    present: clonePhotoEditState(previousState),
    future: nextFuture,
    interactionBase: null,
  });
  return true;
}

export function redoPhotoEdit(photoId: string): boolean {
  if (!photoId) {
    return false;
  }
  const raw = state.records[photoId];
  if (!raw || raw.future.length === 0) {
    return false;
  }

  const [nextState, ...remainingFuture] = raw.future;
  const nextPast = pushPast(raw.past, raw.present);

  writeRecord(photoId, {
    past: nextPast,
    present: clonePhotoEditState(nextState),
    future: remainingFuture,
    interactionBase: null,
  });
  return true;
}

export function removePhotoEditRecord(photoId: string): void {
  if (!photoId || !(photoId in state.records)) {
    return;
  }
  const nextRecords = { ...state.records };
  delete nextRecords[photoId];
  state = { records: nextRecords };
  emitChange();
}

export function clearAllPhotoEdits(): void {
  if (Object.keys(state.records).length === 0) {
    return;
  }
  state = { records: {} };
  emitChange();
}

export function usePhotoEditStore(): PhotoEditStoreState {
  return useSyncExternalStore(
    subscribePhotoEditStore,
    getPhotoEditStoreSnapshot,
    getPhotoEditStoreServerSnapshot
  );
}
