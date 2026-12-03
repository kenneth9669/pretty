import {
  computeCompositionGeometry,
  renderCompositionToCanvas,
  type GroupOverlayOptions,
  type RenderablePhotoSource,
} from "@/lib/layout-engine";
import { resolveCatalogStickerItem } from "@/lib/stickers/geometry";
import {
  EXPORT_ASPECT_OPTIONS,
  EXPORT_FORMATS,
  EXPORT_QUALITY_PRESETS,
  MAX_EXPORT_EDGE,
  MAX_EXPORT_PIXELS,
  MIN_EXPORT_EDGE,
  type ComputedExportDimensions,
  type ExportAspectOption,
  type ExportFormat,
  type ExportQualityPreset,
  type ExportSettings,
  type ExportValidationResult,
} from "@/types/export";
import type {
  FreeformSlotSpec,
  LayoutCustomization,
  LayoutId,
} from "@/types/layout";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker, UploadedStickerAsset } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

const QUALITY_SCALE_MULTIPLIER: Record<ExportQualityPreset, number> = {
  standard: 0.75,
  high: 1.0,
  maximum: 1.5,
};

const ASPECT_RATIO_TARGET: Record<
  Exclude<ExportAspectOption, "layout">,
  number
> = {
  square: 1,
  "portrait-4-5": 4 / 5,
  "story-9-16": 9 / 16,
};

export function validateExportSettings(
  settings: ExportSettings
): ExportValidationResult {
  if (!EXPORT_FORMATS.includes(settings.format)) {
    return { valid: false, error: "Unsupported export format." };
  }
  if (!EXPORT_QUALITY_PRESETS.includes(settings.qualityPreset)) {
    return { valid: false, error: "Unsupported quality preset." };
  }
  if (!EXPORT_ASPECT_OPTIONS.includes(settings.aspectOption)) {
    return { valid: false, error: "Unsupported aspect ratio option." };
  }
  if (
    !Number.isFinite(settings.jpegQuality) ||
    settings.jpegQuality < 0.5 ||
    settings.jpegQuality > 1.0
  ) {
    return {
      valid: false,
      error: "JPEG quality must be between 50% and 100%.",
    };
  }
  return { valid: true, error: null };
}

/**
 * Computes memory-safe export dimensions and render scale for the given
 * layout customization and export settings.
 */
export function computeExportDimensions(
  layoutConfig: LayoutCustomization,
  settings: ExportSettings,
  freeformSlots?: readonly FreeformSlotSpec[]
): ComputedExportDimensions {
  const geometry = computeCompositionGeometry(layoutConfig, freeformSlots);
  const desiredScale = QUALITY_SCALE_MULTIPLIER[settings.qualityPreset] ?? 1.0;

  let rawWidth = geometry.canvasWidth * desiredScale;
  let rawHeight = geometry.canvasHeight * desiredScale;

  if (settings.aspectOption !== "layout") {
    const targetRatio = ASPECT_RATIO_TARGET[settings.aspectOption];
    const currentRatio = rawWidth / rawHeight;
    if (currentRatio > targetRatio) {
      // Composition is wider than target aspect: expand height to contain cleanly
      rawHeight = rawWidth / targetRatio;
    } else {
      // Composition is taller than target aspect: expand width to contain cleanly
      rawWidth = rawHeight * targetRatio;
    }
  }

  let clampRatio = 1;
  let clampedByMemoryLimit = false;

  const maxEdge = Math.max(rawWidth, rawHeight);
  if (maxEdge > MAX_EXPORT_EDGE) {
    clampRatio = Math.min(clampRatio, MAX_EXPORT_EDGE / maxEdge);
    clampedByMemoryLimit = true;
  }

  const totalPixels = rawWidth * clampRatio * (rawHeight * clampRatio);
  if (totalPixels > MAX_EXPORT_PIXELS) {
    clampRatio *= Math.sqrt(MAX_EXPORT_PIXELS / totalPixels);
    clampedByMemoryLimit = true;
  }

  const outputWidth = Math.max(
    MIN_EXPORT_EDGE,
    Math.round(rawWidth * clampRatio)
  );
  const outputHeight = Math.max(
    MIN_EXPORT_EDGE,
    Math.round(rawHeight * clampRatio)
  );

  // Composition scale fits inside the output canvas
  const fitScaleX = outputWidth / geometry.canvasWidth;
  const fitScaleY = outputHeight / geometry.canvasHeight;
  const compositionScale = Math.min(fitScaleX, fitScaleY);

  return {
    baseWidth: geometry.canvasWidth,
    baseHeight: geometry.canvasHeight,
    outputWidth,
    outputHeight,
    compositionScale,
    clampedByMemoryLimit,
    estimatedMegapixels: Number(
      ((outputWidth * outputHeight) / 1_000_000).toFixed(2)
    ),
  };
}

export function generateExportFilename(
  layoutId: LayoutId,
  format: ExportFormat,
  date: Date = new Date()
): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const ext = format === "jpeg" ? "jpeg" : "png";
  return `pretty-${layoutId}-${yyyy}-${mm}-${dd}.${ext}`;
}

async function decodeImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error("Decoded image has zero dimensions."));
      }
    };
    img.onerror = () => {
      reject(new Error(`Failed to decode image asset: ${src}`));
    };
    img.src = src;
  });
}

export interface LoadedExportAssets {
  decodedPhotos: Map<string, HTMLImageElement>;
  decodedStickers: Map<string, HTMLImageElement>;
}

/**
 * Ensures web fonts, full-resolution captured photos, and all referenced
 * SVG/PNG stickers are fully loaded before high-resolution export rendering.
 */
export async function loadExportAssets(
  photos: readonly (CapturedPhoto | null)[],
  stickers: readonly PlacedSticker[],
  uploadedAssets: readonly UploadedStickerAsset[]
): Promise<LoadedExportAssets> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness rejects in constrained environments
    }
  }

  const decodedPhotos = new Map<string, HTMLImageElement>();
  const uniquePhotos = new Map<string, CapturedPhoto>();
  for (const p of photos) {
    if (p) {
      uniquePhotos.set(p.id, p);
    }
  }

  await Promise.all(
    Array.from(uniquePhotos.values()).map(async (photo) => {
      const img = await decodeImageFromUrl(photo.objectUrl);
      decodedPhotos.set(photo.id, img);
    })
  );

  const decodedStickers = new Map<string, HTMLImageElement>();
  const uniqueStickerIds = new Set<string>();
  for (const s of stickers) {
    uniqueStickerIds.add(s.stickerId);
  }

  await Promise.all(
    Array.from(uniqueStickerIds).map(async (stickerId) => {
      const item = resolveCatalogStickerItem(stickerId, uploadedAssets);
      if (!item || item.kind === "emoji" || !item.imageSrc) {
        return;
      }
      const img = await decodeImageFromUrl(item.imageSrc);
      decodedStickers.set(stickerId, img);
    })
  );

  return { decodedPhotos, decodedStickers };
}

export interface RenderExportPayload {
  layoutConfig: LayoutCustomization;
  freeformSlots?: readonly FreeformSlotSpec[];
  settings: ExportSettings;
  resolvedSlotPhotos: readonly (CapturedPhoto | null)[];
  photoEdits: Readonly<Record<string, PhotoEditState | undefined>>;
  photoStickers: Readonly<Record<string, readonly PlacedSticker[] | undefined>>;
  photoTextLayers: Readonly<
    Record<string, readonly PlacedTextLayer[] | undefined>
  >;
  compositionStickers: readonly PlacedSticker[];
  compositionTextLayers: readonly PlacedTextLayer[];
  uploadedAssets: readonly UploadedStickerAsset[];
  decodedPhotos: ReadonlyMap<string, CanvasImageSource>;
  decodedStickers: ReadonlyMap<string, CanvasImageSource>;
  groupOverlay?: GroupOverlayOptions;
}

/**
 * Renders the full composition onto a target canvas at the exact computed
 * export dimensions using the shared `renderCompositionToCanvas` pipeline.
 */
export function renderExportToCanvas(
  targetCanvas: HTMLCanvasElement,
  payload: RenderExportPayload
): ComputedExportDimensions {
  const validation = validateExportSettings(payload.settings);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Invalid export settings.");
  }

  const dims = computeExportDimensions(
    payload.layoutConfig,
    payload.settings,
    payload.freeformSlots
  );
  const useTransparentBg =
    payload.settings.format === "png" &&
    payload.settings.transparentBackground;

  const slotSources: (RenderablePhotoSource | null)[] =
    payload.resolvedSlotPhotos.map((photo) => {
      if (!photo) return null;
      const decoded = payload.decodedPhotos.get(photo.id);
      if (!decoded) return null;
      const isHtmlImg =
        typeof HTMLImageElement !== "undefined" &&
        decoded instanceof HTMLImageElement;
      const naturalW =
        isHtmlImg && decoded.naturalWidth > 0
          ? decoded.naturalWidth
          : photo.width;
      const naturalH =
        isHtmlImg && decoded.naturalHeight > 0
          ? decoded.naturalHeight
          : photo.height;
      return {
        id: photo.id,
        image: decoded,
        width: naturalW,
        height: naturalH,
        edit: payload.photoEdits[photo.id] ?? null,
        stickers: payload.photoStickers[photo.id] ?? [],
        textLayers: payload.photoTextLayers[photo.id] ?? [],
      };
    });

  if (payload.settings.aspectOption === "layout") {
    renderCompositionToCanvas(targetCanvas, payload.layoutConfig, slotSources, {
      scale: dims.compositionScale,
      freeformSlots:
        payload.layoutConfig.mode === "playground"
          ? payload.freeformSlots
          : undefined,
      compositionStickers: payload.compositionStickers,
      compositionTextLayers: payload.compositionTextLayers,
      uploadedStickerAssets: payload.uploadedAssets,
      decodedStickerImages: payload.decodedStickers,
      transparentBackground: useTransparentBg,
      groupOverlay: payload.groupOverlay,
    });
    return dims;
  }

  // Aspect-ratio framing: render composition at high resolution, then center-fit onto target aspect canvas
  const compCanvas = document.createElement("canvas");
  try {
    renderCompositionToCanvas(compCanvas, payload.layoutConfig, slotSources, {
      scale: dims.compositionScale,
      freeformSlots:
        payload.layoutConfig.mode === "playground"
          ? payload.freeformSlots
          : undefined,
      compositionStickers: payload.compositionStickers,
      compositionTextLayers: payload.compositionTextLayers,
      uploadedStickerAssets: payload.uploadedAssets,
      decodedStickerImages: payload.decodedStickers,
      transparentBackground: useTransparentBg,
      groupOverlay: payload.groupOverlay,
    });

    targetCanvas.width = dims.outputWidth;
    targetCanvas.height = dims.outputHeight;
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) {
      throw new Error("Unable to allocate 2D canvas context for export.");
    }

    if (useTransparentBg) {
      ctx.clearRect(0, 0, dims.outputWidth, dims.outputHeight);
    } else {
      ctx.fillStyle = payload.layoutConfig.backgroundColor;
      ctx.fillRect(0, 0, dims.outputWidth, dims.outputHeight);
    }

    const offsetX = Math.round((dims.outputWidth - compCanvas.width) / 2);
    const offsetY = Math.round((dims.outputHeight - compCanvas.height) / 2);
    ctx.drawImage(compCanvas, offsetX, offsetY);
  } finally {
    compCanvas.width = 0;
    compCanvas.height = 0;
  }

  return dims;
}

export async function exportCompositionToBlob(
  payload: RenderExportPayload
): Promise<{
  blob: Blob;
  dimensions: ComputedExportDimensions;
  mimeType: "image/png" | "image/jpeg";
}> {
  const exportCanvas = document.createElement("canvas");
  const mimeType =
    payload.settings.format === "jpeg" ? "image/jpeg" : "image/png";

  try {
    const dimensions = renderExportToCanvas(exportCanvas, payload);
    const qualityArg =
      mimeType === "image/jpeg" ? payload.settings.jpegQuality : undefined;

    const blob = await new Promise<Blob>((resolve, reject) => {
      exportCanvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(
              new Error(
                "Unable to encode composition image. Try a lower quality preset if your device is low on memory."
              )
            );
          }
        },
        mimeType,
        qualityArg
      );
    });

    return { blob, dimensions, mimeType };
  } finally {
    exportCanvas.width = 0;
    exportCanvas.height = 0;
  }
}

export function triggerBrowserBlobDownload(
  blob: Blob,
  filename: string
): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  if ("download" in anchor) {
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1500);
    return;
  }

  // Fallback for mobile browsers without <a download> support
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10000);
}
