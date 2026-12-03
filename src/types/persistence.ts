import type { CameraEffectsState } from "@/lib/camera-effects-store";
import type { LayoutSessionState } from "@/lib/layout-session-store";
import type { GroupSessionState } from "@/types/group";
import type { CaptureSettings } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export const PRETTY_DB_NAME = "pretty-booth-db";
export const PRETTY_DB_VERSION = 1;
export const ACTIVE_DRAFT_ID = "active-draft";
export const DEFAULT_CREATION_NAME = "Untitled Creation";

export const IDB_STORES = {
  creations: "creations",
  assets: "assets",
} as const;

export interface StoredPhotoMetadata {
  id: string;
  slotIndex: number;
  width: number;
  height: number;
  capturedAt: number;
  mirrored: boolean;
  assetKey: string;
}

export interface StoredUploadedStickerMetadata {
  id: string;
  name: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: number;
  assetKey: string;
}

export interface StoredLayoutSnapshot {
  customization: LayoutSessionState["customization"];
  slotPhotoIds: LayoutSessionState["slotPhotoIds"];
  freeformSlots: LayoutSessionState["freeformSlots"];
  selectedFreeformSlotId: LayoutSessionState["selectedFreeformSlotId"];
  savedArrangements: LayoutSessionState["savedArrangements"];
  activeSavedId: LayoutSessionState["activeSavedId"];
}

export interface StoredCreationRecord {
  id: string;
  isDraft: boolean;
  name: string;
  createdAt: number;
  updatedAt: number;
  photoCount: number;
  layoutSummary: string;
  themeId: string | null;
  thumbnailDataUrl: string | null;
  captureSettings: CaptureSettings;
  photos: StoredPhotoMetadata[];
  layoutState: StoredLayoutSnapshot;
  photoEdits: Record<string, PhotoEditState>;
  stickerScopes: Record<string, PlacedSticker[]>;
  uploadedStickers: StoredUploadedStickerMetadata[];
  textScopes: Record<string, PlacedTextLayer[]>;
  cameraEffects: CameraEffectsState;
  /** Optional Stage 13 group booth state (absent on pre-Stage-13 creations) */
  groupState?: GroupSessionState;
}

export interface StoredAssetRecord {
  assetKey: string;
  creationId: string;
  kind: "photo" | "uploaded-sticker";
  blob: Blob;
}

export interface CreationListItem {
  id: string;
  isDraft: boolean;
  name: string;
  createdAt: number;
  updatedAt: number;
  photoCount: number;
  layoutSummary: string;
  themeId: string | null;
  thumbnailDataUrl: string | null;
}

export type CreationSortOrder = "recent" | "oldest" | "name";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface StorageQuotaInfo {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  nearLimit: boolean;
}
