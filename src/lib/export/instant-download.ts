import {
  exportCompositionToBlob,
  generateExportFilename,
  loadExportAssets,
  triggerBrowserBlobDownload,
} from "@/lib/export/export-engine";
import {
  getGroupSessionSnapshot,
  getParticipantLabelForPhoto,
} from "@/lib/group-store";
import { getLayoutSessionSnapshot } from "@/lib/layout-session-store";
import {
  drawEditedPhotoToContext,
  isDefaultPhotoEdit,
} from "@/lib/photo-edit-engine";
import { getPhotoEditStoreSnapshot } from "@/lib/photo-edit-store";
import { getStickerStoreSnapshot } from "@/lib/sticker-store";
import { getTextStoreSnapshot } from "@/lib/text-store";
import type { ExportSettings } from "@/types/export";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export interface InstantDownloadResult {
  filename: string;
  method: "download" | "share" | "open";
}

function decodePhotoFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to decode captured photo."));
    img.src = url;
  });
}

async function deliverBlobToUser(
  blob: Blob,
  filename: string
): Promise<"download" | "share" | "open"> {
  const supportsAnchorDownload =
    typeof document !== "undefined" &&
    "download" in document.createElement("a");

  if (supportsAnchorDownload) {
    try {
      triggerBrowserBlobDownload(blob, filename);
      return "download";
    } catch {
      // Fall through to Web Share / new-tab fallback
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof File !== "undefined"
  ) {
    try {
      const file = new File([blob], filename, { type: blob.type || "image/png" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "PRETTY" });
        return "share";
      }
    } catch {
      // Fall through to window.open fallback
    }
  }

  if (typeof window !== "undefined") {
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }, 10000);
    if (opened) {
      return "open";
    }
  }

  throw new Error(
    "Your browser blocked the download. Try opening the Export page or allowing popups/downloads."
  );
}

/**
 * Downloads a single captured photo immediately at full resolution, applying
 * any active non-destructive camera filter/effect without altering the raw Blob.
 */
export async function downloadSingleCapturedPhoto(
  photo: CapturedPhoto,
  shotNumber: number
): Promise<InstantDownloadResult> {
  const edit = getPhotoEditStoreSnapshot().records[photo.id]?.present ?? null;
  const stamp = new Date(photo.capturedAt)
    .toISOString()
    .slice(11, 19)
    .replace(/:/g, "");
  const filename = `pretty-shot-${shotNumber}-${stamp}.png`;

  let outputBlob = photo.blob;

  if (edit && !isDefaultPhotoEdit(edit) && typeof document !== "undefined") {
    const img = await decodePhotoFromUrl(photo.objectUrl);
    const canvas = document.createElement("canvas");
    canvas.width = photo.width;
    canvas.height = photo.height;
    try {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawEditedPhotoToContext(
          ctx,
          img,
          img.naturalWidth || photo.width,
          img.naturalHeight || photo.height,
          0,
          0,
          photo.width,
          photo.height,
          edit
        );
        const encoded = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob((res) => resolve(res), "image/png");
        });
        if (encoded) {
          outputBlob = encoded;
        }
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const method = await deliverBlobToUser(outputBlob, filename);
  return { filename, method };
}

/**
 * Exports and downloads the complete photo strip / collage immediately using
 * the shared high-resolution Stage 7 export renderer.
 */
export async function downloadCurrentPhotoStrip(
  resolvedSlotPhotos: readonly (CapturedPhoto | null)[]
): Promise<InstantDownloadResult> {
  const layoutSnap = getLayoutSessionSnapshot();
  const editRecords = getPhotoEditStoreSnapshot().records;
  const stickerSnap = getStickerStoreSnapshot();
  const textSnap = getTextStoreSnapshot();
  const groupState = getGroupSessionSnapshot();

  const compositionStickers = stickerSnap.scopes.composition?.present ?? [];
  const compositionTextLayers = textSnap.scopes.composition?.present ?? [];
  const allStickers: PlacedSticker[] = [...compositionStickers];
  const photoEdits: Record<string, PhotoEditState | undefined> = {};
  const photoStickers: Record<string, readonly PlacedSticker[] | undefined> = {};
  const photoTextLayers: Record<string, readonly PlacedTextLayer[] | undefined> =
    {};

  for (const photo of resolvedSlotPhotos) {
    if (!photo) continue;
    photoEdits[photo.id] = editRecords[photo.id]?.present;
    const pStickers = stickerSnap.scopes[`photo:${photo.id}`]?.present;
    photoStickers[photo.id] = pStickers;
    if (pStickers?.length) {
      allStickers.push(...pStickers);
    }
    photoTextLayers[photo.id] = textSnap.scopes[`photo:${photo.id}`]?.present;
  }

  const { decodedPhotos, decodedStickers } = await loadExportAssets(
    resolvedSlotPhotos,
    allStickers,
    stickerSnap.uploadedAssets
  );

  const settings: ExportSettings = {
    format: "png",
    qualityPreset: "high",
    jpegQuality: 92,
    aspectOption: "layout",
    transparentBackground: false,
  };

  const { blob } = await exportCompositionToBlob({
    layoutConfig: layoutSnap.customization,
    freeformSlots:
      layoutSnap.customization.mode === "playground"
        ? layoutSnap.freeformSlots
        : undefined,
    settings,
    resolvedSlotPhotos,
    photoEdits,
    photoStickers,
    photoTextLayers,
    compositionStickers,
    compositionTextLayers,
    uploadedAssets: stickerSnap.uploadedAssets,
    decodedPhotos,
    decodedStickers,
    groupOverlay: groupState.enabled
      ? {
          enabled: true,
          groupName: groupState.groupName,
          groupSubtitle: groupState.groupSubtitle,
          showGroupHeader: groupState.showGroupHeader,
          showParticipantLabels: groupState.showParticipantLabels,
          slotLabels: resolvedSlotPhotos.map((p) =>
            getParticipantLabelForPhoto(groupState, p?.id)
          ),
        }
      : undefined,
  });

  const filename = generateExportFilename(
    layoutSnap.customization.layoutId,
    settings.format
  );
  const method = await deliverBlobToUser(blob, filename);
  return { filename, method };
}
