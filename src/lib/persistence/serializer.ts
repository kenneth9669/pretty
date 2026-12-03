import {
  getCameraEffectsSnapshot,
  setCameraEffect,
  setCameraFilterPreset,
} from "@/lib/camera-effects-store";
import { loadExportAssets } from "@/lib/export/export-engine";
import {
  getGroupSessionSnapshot,
  getParticipantLabelForPhoto,
  restoreGroupFromPersistence,
} from "@/lib/group-store";
import {
  getLayoutDefinition,
  renderCompositionToCanvas,
  type RenderablePhotoSource,
} from "@/lib/layout-engine";
import {
  getLayoutSessionSnapshot,
  resolveFreeformSlotPhotos,
  resolveSlotPhotos,
  restoreLayoutSessionState,
} from "@/lib/layout-session-store";
import { clonePhotoEditState } from "@/lib/photo-edit-engine";
import {
  getPhotoEditStoreSnapshot,
  restoreAllPhotoEditsFromPersistence,
} from "@/lib/photo-edit-store";
import {
  getPhotoSessionSnapshot,
  restorePhotoSessionFromPersistence,
} from "@/lib/photo-session-store";
import {
  getStickerStoreSnapshot,
  restoreAllStickersFromPersistence,
} from "@/lib/sticker-store";
import {
  getTextStoreSnapshot,
  restoreAllTextFromPersistence,
} from "@/lib/text-store";
import {
  getThemeStoreSnapshot,
  restoreThemeFromPersistence,
} from "@/lib/themes/theme-store";
import type {
  StoredAssetRecord,
  StoredCreationRecord,
  StoredPhotoMetadata,
  StoredUploadedStickerMetadata,
} from "@/types/persistence";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker, UploadedStickerAsset } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export function buildPhotoAssetKey(creationId: string, photoId: string): string {
  return `${creationId}::photo::${photoId}`;
}

export function buildStickerAssetKey(
  creationId: string,
  assetId: string
): string {
  return `${creationId}::sticker::${assetId}`;
}

function createSafeObjectUrl(blob: Blob): string {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    try {
      return URL.createObjectURL(blob);
    } catch {
      return `blob:mock-${Date.now()}`;
    }
  }
  return `blob:mock-${Date.now()}`;
}

/**
 * Generates a lightweight JPEG thumbnail via the shared Canvas composition
 * renderer when running in a browser environment.
 */
export async function generateCreationThumbnailDataUrl(): Promise<string | null> {
  if (typeof document === "undefined") {
    return null;
  }
  const photoSession = getPhotoSessionSnapshot();
  const availablePhotos = photoSession.slots.filter(
    (p): p is CapturedPhoto => p !== null
  );
  if (availablePhotos.length === 0) {
    return null;
  }

  try {
    const layoutSnap = getLayoutSessionSnapshot();
    const editRecords = getPhotoEditStoreSnapshot().records;
    const stickerSnap = getStickerStoreSnapshot();
    const textSnap = getTextStoreSnapshot();
    const layoutDef = getLayoutDefinition(layoutSnap.customization.layoutId);

    const resolvedPhotos =
      layoutSnap.customization.mode === "playground"
        ? resolveFreeformSlotPhotos(availablePhotos, layoutSnap.freeformSlots)
        : resolveSlotPhotos(
            availablePhotos,
            layoutDef.slotCount,
            layoutSnap.slotPhotoIds
          );

    const compStickers = stickerSnap.scopes.composition?.present ?? [];
    const compText = textSnap.scopes.composition?.present ?? [];

    const allStickers: PlacedSticker[] = [...compStickers];
    for (const photo of resolvedPhotos) {
      if (photo) {
        const photoStickers = stickerSnap.scopes[`photo:${photo.id}`]?.present;
        if (photoStickers) {
          allStickers.push(...photoStickers);
        }
      }
    }

    const { decodedPhotos, decodedStickers } = await loadExportAssets(
      resolvedPhotos,
      allStickers,
      stickerSnap.uploadedAssets
    );

    const slotSources: (RenderablePhotoSource | null)[] = resolvedPhotos.map(
      (photo) => {
        if (!photo) return null;
        const img = decodedPhotos.get(photo.id);
        if (!img) return null;
        return {
          id: photo.id,
          image: img,
          width: photo.width,
          height: photo.height,
          edit: editRecords[photo.id]?.present ?? null,
          stickers: stickerSnap.scopes[`photo:${photo.id}`]?.present ?? [],
          textLayers: textSnap.scopes[`photo:${photo.id}`]?.present ?? [],
        };
      }
    );

    const canvas = document.createElement("canvas");
    const groupState = getGroupSessionSnapshot();
    renderCompositionToCanvas(canvas, layoutSnap.customization, slotSources, {
      scale: 0.28,
      freeformSlots:
        layoutSnap.customization.mode === "playground"
          ? layoutSnap.freeformSlots
          : undefined,
      compositionStickers: compStickers,
      compositionTextLayers: compText,
      uploadedStickerAssets: stickerSnap.uploadedAssets,
      decodedStickerImages: decodedStickers,
      groupOverlay: groupState.enabled
        ? {
            enabled: true,
            groupName: groupState.groupName,
            groupSubtitle: groupState.groupSubtitle,
            showGroupHeader: groupState.showGroupHeader,
            showParticipantLabels: groupState.showParticipantLabels,
            slotLabels: resolvedPhotos.map((p) =>
              getParticipantLabelForPhoto(groupState, p?.id)
            ),
          }
        : undefined,
    });

    return canvas.toDataURL("image/jpeg", 0.78);
  } catch {
    return null;
  }
}

/**
 * Computes a deterministic string fingerprint of the current editable session
 * so automatic draft saving skips redundant IndexedDB writes when nothing changed.
 */
export function computeSessionFingerprint(): string {
  const photoSnap = getPhotoSessionSnapshot();
  const layoutSnap = getLayoutSessionSnapshot();
  const editSnap = getPhotoEditStoreSnapshot();
  const stickerSnap = getStickerStoreSnapshot();
  const textSnap = getTextStoreSnapshot();
  const themeSnap = getThemeStoreSnapshot();
  const cameraFx = getCameraEffectsSnapshot();
  const groupSnap = getGroupSessionSnapshot();

  const photoIds = photoSnap.slots.map((p) => (p ? p.id : null));
  const stickerData: Record<string, PlacedSticker[]> = {};
  for (const [k, v] of Object.entries(stickerSnap.scopes)) {
    stickerData[k] = v.present;
  }
  const textData: Record<string, PlacedTextLayer[]> = {};
  for (const [k, v] of Object.entries(textSnap.scopes)) {
    textData[k] = v.present;
  }
  const editData: Record<string, PhotoEditState> = {};
  for (const [k, v] of Object.entries(editSnap.records)) {
    editData[k] = v.present;
  }

  return JSON.stringify({
    photoIds,
    customization: layoutSnap.customization,
    slotPhotoIds: layoutSnap.slotPhotoIds,
    freeformSlots: layoutSnap.freeformSlots,
    editData,
    stickerData,
    uploadedAssetIds: stickerSnap.uploadedAssets.map((a) => a.id),
    textData,
    themeId: themeSnap.activeThemeId,
    cameraFx,
    groupSnap,
  });
}

/**
 * Serializes all client stores into a persistent `StoredCreationRecord` +
 * isolated `StoredAssetRecord[]` (without runtime-only `objectUrl`s or `MediaStream`s).
 */
export function serializeCurrentSession(options: {
  id: string;
  isDraft: boolean;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnailDataUrl?: string | null;
}): { record: StoredCreationRecord; assets: StoredAssetRecord[] } {
  const photoSnap = getPhotoSessionSnapshot();
  const layoutSnap = getLayoutSessionSnapshot();
  const editSnap = getPhotoEditStoreSnapshot();
  const stickerSnap = getStickerStoreSnapshot();
  const textSnap = getTextStoreSnapshot();
  const themeSnap = getThemeStoreSnapshot();
  const cameraFx = getCameraEffectsSnapshot();
  const groupSnap = getGroupSessionSnapshot();

  const assets: StoredAssetRecord[] = [];
  const photos: StoredPhotoMetadata[] = [];

  photoSnap.slots.forEach((slot, slotIndex) => {
    if (!slot) return;
    const assetKey = buildPhotoAssetKey(options.id, slot.id);
    photos.push({
      id: slot.id,
      slotIndex,
      width: slot.width,
      height: slot.height,
      capturedAt: slot.capturedAt,
      mirrored: slot.mirrored,
      assetKey,
    });
    assets.push({
      assetKey,
      creationId: options.id,
      kind: "photo",
      blob: slot.blob,
    });
  });

  const uploadedStickers: StoredUploadedStickerMetadata[] = [];
  for (const asset of stickerSnap.uploadedAssets) {
    const assetKey = buildStickerAssetKey(options.id, asset.id);
    uploadedStickers.push({
      id: asset.id,
      name: asset.name,
      width: asset.width,
      height: asset.height,
      sizeBytes: asset.sizeBytes,
      createdAt: asset.createdAt,
      assetKey,
    });
    assets.push({
      assetKey,
      creationId: options.id,
      kind: "uploaded-sticker",
      blob: asset.blob,
    });
  }

  const photoEdits: Record<string, PhotoEditState> = {};
  for (const [photoId, rec] of Object.entries(editSnap.records)) {
    photoEdits[photoId] = clonePhotoEditState(rec.present);
  }

  const stickerScopes: Record<string, PlacedSticker[]> = {};
  for (const [scopeKey, entry] of Object.entries(stickerSnap.scopes)) {
    stickerScopes[scopeKey] = entry.present.map((s) => ({ ...s }));
  }

  const textScopes: Record<string, PlacedTextLayer[]> = {};
  for (const [scopeKey, entry] of Object.entries(textSnap.scopes)) {
    textScopes[scopeKey] = entry.present.map((l) => ({
      ...l,
      style: { ...l.style },
    }));
  }

  const layoutDef = getLayoutDefinition(layoutSnap.customization.layoutId);
  const layoutSummary =
    layoutSnap.customization.mode === "playground"
      ? "Playground Collage"
      : `${layoutDef.shortName} · ${layoutSnap.customization.orientation}`;

  const record: StoredCreationRecord = {
    id: options.id,
    isDraft: options.isDraft,
    name: options.name.trim() || "Untitled Creation",
    createdAt: options.createdAt,
    updatedAt: options.updatedAt,
    photoCount: photos.length,
    layoutSummary,
    themeId: themeSnap.activeThemeId,
    thumbnailDataUrl: options.thumbnailDataUrl ?? null,
    captureSettings: { ...photoSnap.settings },
    photos,
    layoutState: {
      customization: {
        ...layoutSnap.customization,
        customCanvas: layoutSnap.customization.customCanvas
          ? { ...layoutSnap.customization.customCanvas }
          : undefined,
      },
      slotPhotoIds: [...layoutSnap.slotPhotoIds],
      freeformSlots: layoutSnap.freeformSlots.map((s) => ({ ...s })),
      selectedFreeformSlotId: layoutSnap.selectedFreeformSlotId,
      savedArrangements: layoutSnap.savedArrangements.map((a) => ({ ...a })),
      activeSavedId: layoutSnap.activeSavedId,
    },
    photoEdits,
    stickerScopes,
    uploadedStickers,
    textScopes,
    cameraEffects: { ...cameraFx },
    groupState: {
      ...groupSnap,
      participants: groupSnap.participants.map((p) => ({ ...p })),
      photoAssignments: { ...groupSnap.photoAssignments },
    },
  };

  return { record, assets };
}

/**
 * Deserializes a stored creation and its binary assets into all runtime stores,
 * regenerating fresh object URLs and replacing any previous session state cleanly.
 */
export function hydrateCreationIntoStores(
  record: StoredCreationRecord,
  assets: readonly StoredAssetRecord[]
): void {
  const assetByKey = new Map<string, StoredAssetRecord>(
    assets.map((a) => [a.assetKey, a])
  );

  // 1. Reconstruct photo slots (revoking previous object URLs inside store helper)
  const slotLength = Math.max(
    record.captureSettings.photoCount,
    record.photos.reduce((max, p) => Math.max(max, p.slotIndex + 1), 0)
  );
  const slots: (CapturedPhoto | null)[] = Array.from(
    { length: slotLength },
    () => null
  );

  for (const meta of record.photos) {
    const asset = assetByKey.get(meta.assetKey);
    if (!asset) continue;
    slots[meta.slotIndex] = {
      id: meta.id,
      blob: asset.blob,
      objectUrl: createSafeObjectUrl(asset.blob),
      width: meta.width,
      height: meta.height,
      capturedAt: meta.capturedAt,
      mirrored: meta.mirrored,
    };
  }
  restorePhotoSessionFromPersistence(record.captureSettings, slots);

  // 2. Restore layout & scrapbook state
  restoreLayoutSessionState({
    ...record.layoutState,
    initializedForPhotoCount: record.photoCount,
    hasUserSelectedLayout: true,
  });

  // 3. Restore per-photo edits
  restoreAllPhotoEditsFromPersistence(record.photoEdits);

  // 4. Restore uploaded PNG sticker assets & placed sticker scopes
  const uploadedAssets: UploadedStickerAsset[] = [];
  for (const meta of record.uploadedStickers) {
    const asset = assetByKey.get(meta.assetKey);
    if (!asset) continue;
    uploadedAssets.push({
      id: meta.id,
      name: meta.name,
      blob: asset.blob,
      objectUrl: createSafeObjectUrl(asset.blob),
      width: meta.width,
      height: meta.height,
      sizeBytes: meta.sizeBytes,
      createdAt: meta.createdAt,
    });
  }
  restoreAllStickersFromPersistence(record.stickerScopes, uploadedAssets);

  // 5. Restore typography & text scopes
  restoreAllTextFromPersistence(record.textScopes);

  // 6. Restore theme, camera recommendations & group state (backward-compatible)
  restoreThemeFromPersistence(record.themeId);
  setCameraFilterPreset(record.cameraEffects.filterPreset);
  setCameraEffect(
    record.cameraEffects.effectId,
    record.cameraEffects.intensity
  );
  restoreGroupFromPersistence(record.groupState ?? null);
}
