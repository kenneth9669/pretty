import {
  drawForegroundDecorations,
  isDarkBackground,
  traceRoundedRect,
} from "@/lib/layout-engine/decorations";
import { computeCompositionGeometry } from "@/lib/layout-engine/geometry";
import {
  drawScrapbookPaperTexture,
  drawScrapbookSlotBackdrop,
  drawScrapbookSlotForeground,
} from "@/lib/layout-engine/scrapbook";
import { drawEditedPhotoToContext } from "@/lib/photo-edit-engine";
import { drawStickersToContext } from "@/lib/stickers/geometry";
import { drawTextLayersToContext } from "@/lib/text/renderer";
import type {
  ComputedCompositionGeometry,
  FreeformSlotSpec,
  LayoutCustomization,
} from "@/types/layout";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker, UploadedStickerAsset } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export interface RenderablePhotoSource {
  id: string;
  image: CanvasImageSource;
  width: number;
  height: number;
  edit?: PhotoEditState | null;
  stickers?: readonly PlacedSticker[];
  textLayers?: readonly PlacedTextLayer[];
}

export interface GroupOverlayOptions {
  enabled: boolean;
  groupName?: string;
  groupSubtitle?: string;
  showGroupHeader?: boolean;
  showParticipantLabels?: boolean;
  slotLabels?: readonly (string | null)[];
}

export interface RenderCompositionOptions {
  /**
   * Resolution multiplier relative to logical print dimensions.
   * Use e.g. 0.45–0.65 for responsive interactive previews and 1 (or 2) for full-res export.
   */
  scale?: number;
  /** Optional freeform slots when `config.mode === "playground"` */
  freeformSlots?: readonly FreeformSlotSpec[];
  /** Stickers placed on the overall composition canvas */
  compositionStickers?: readonly PlacedSticker[];
  /** Text layers placed on the overall composition canvas */
  compositionTextLayers?: readonly PlacedTextLayer[];
  /** Session-uploaded custom PNG sticker assets */
  uploadedStickerAssets?: readonly UploadedStickerAsset[];
  /** Decoded HTMLImageElement / CanvasImageSource map keyed by stickerId */
  decodedStickerImages?: ReadonlyMap<string, CanvasImageSource>;
  /** When true, omits opaque background fill so PNG exports preserve transparency */
  transparentBackground?: boolean;
  /** Optional Stage 13 group title/subtitle and per-slot participant label pills */
  groupOverlay?: GroupOverlayOptions;
}

/**
 * Pure, UI-independent HTML5 Canvas composition renderer.
 * Draws the background, scrapbook paper textures, template decorations,
 * rotated/freeform or grid-aligned photo slots, borders, stickers, and text layers.
 */
export function renderCompositionToCanvas(
  canvas: HTMLCanvasElement,
  config: LayoutCustomization,
  slotSources: readonly (RenderablePhotoSource | null)[],
  options?: RenderCompositionOptions
): ComputedCompositionGeometry {
  const scale = Math.max(0.1, options?.scale ?? 1);
  const geometry = computeCompositionGeometry(config, options?.freeformSlots);

  const targetWidth = Math.max(1, Math.round(geometry.canvasWidth * scale));
  const targetHeight = Math.max(1, Math.round(geometry.canvasHeight * scale));

  if (canvas.width !== targetWidth) {
    canvas.width = targetWidth;
  }
  if (canvas.height !== targetHeight) {
    canvas.height = targetHeight;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return geometry;
  }

  ctx.save();
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. Solid background fill + scrapbook paper texture (or clear for transparent PNG export)
  if (options?.transparentBackground) {
    ctx.clearRect(0, 0, geometry.canvasWidth, geometry.canvasHeight);
  } else {
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(0, 0, geometry.canvasWidth, geometry.canvasHeight);
    drawScrapbookPaperTexture(ctx, config, geometry);
  }

  const darkBg = isDarkBackground(config.backgroundColor);

  // 2. Photo slots (drawn bottom-to-top in array order so overlapping arrangements layer cleanly)
  for (const slot of geometry.slots) {
    const source = slotSources[slot.index] ?? null;
    const rot = slot.rotationRad ?? 0;
    const cx = slot.x + slot.width / 2;
    const cy = slot.y + slot.height / 2;

    ctx.save();
    if (rot !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.translate(-cx, -cy);
    }

    // Scrapbook backdrop (shadows, polaroid frame, torn paper, layered card)
    drawScrapbookSlotBackdrop(ctx, slot, config);

    // Clip to rounded slot frame
    ctx.save();
    traceRoundedRect(
      ctx,
      slot.x,
      slot.y,
      slot.width,
      slot.height,
      slot.cornerRadius
    );
    ctx.clip();

    if (source) {
      drawEditedPhotoToContext(
        ctx,
        source.image,
        source.width,
        source.height,
        slot.x,
        slot.y,
        slot.width,
        slot.height,
        source.edit
      );

      if (source.stickers && source.stickers.length > 0) {
        drawStickersToContext(
          ctx,
          source.stickers,
          options?.uploadedStickerAssets ?? [],
          options?.decodedStickerImages ?? new Map(),
          slot.x,
          slot.y,
          slot.width,
          slot.height,
          0.24
        );
      }

      if (source.textLayers && source.textLayers.length > 0) {
        drawTextLayersToContext(
          ctx,
          source.textLayers,
          slot.x,
          slot.y,
          slot.width,
          slot.height
        );
      }
    } else {
      // Missing photo placeholder — never duplicates existing photos
      ctx.fillStyle = darkBg
        ? "rgba(255, 240, 245, 0.12)"
        : "rgba(249, 224, 234, 0.72)";
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height);

      const inset = Math.min(20, Math.min(slot.width, slot.height) * 0.08);
      ctx.strokeStyle = darkBg
        ? "rgba(255, 228, 238, 0.42)"
        : "rgba(196, 134, 158, 0.6)";
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      traceRoundedRect(
        ctx,
        slot.x + inset,
        slot.y + inset,
        Math.max(10, slot.width - inset * 2),
        Math.max(10, slot.height - inset * 2),
        Math.max(0, slot.cornerRadius - inset * 0.5)
      );
      ctx.stroke();
      ctx.setLineDash([]);

      const centerX = slot.x + slot.width / 2;
      const centerY = slot.y + slot.height / 2;
      const titleFontSize = Math.max(
        18,
        Math.min(34, Math.round(Math.min(slot.width, slot.height) * 0.085))
      );
      const subFontSize = Math.max(14, Math.round(titleFontSize * 0.65));

      ctx.fillStyle = darkBg
        ? "rgba(255, 240, 246, 0.88)"
        : "#8f6172";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${titleFontSize}px Georgia, Cambria, "Times New Roman", serif`;
      ctx.fillText(`Photo ${slot.index + 1}`, centerX, centerY - subFontSize * 0.75);

      ctx.fillStyle = darkBg
        ? "rgba(255, 240, 246, 0.65)"
        : "#ae8494";
      ctx.font = `500 ${subFontSize}px Arial, Helvetica, sans-serif`;
      ctx.fillText("Empty slot", centerX, centerY + titleFontSize * 0.65);
    }

    ctx.restore();

    // Optional slot border
    if (config.borderEnabled && config.borderWidth > 0) {
      ctx.save();
      ctx.strokeStyle = config.borderColor;
      ctx.lineWidth = config.borderWidth;
      traceRoundedRect(
        ctx,
        slot.x,
        slot.y,
        slot.width,
        slot.height,
        slot.cornerRadius
      );
      ctx.stroke();
      ctx.restore();
    }

    // Scrapbook foreground accents (e.g. washi tape strip)
    drawScrapbookSlotForeground(ctx, slot);

    // Stage 13 optional participant name pill on slot
    const slotLabel = options?.groupOverlay?.enabled &&
      options.groupOverlay.showParticipantLabels
        ? options.groupOverlay.slotLabels?.[slot.index] ?? null
        : null;
    if (slotLabel) {
      ctx.save();
      const fontSize = Math.max(
        13,
        Math.min(22, Math.round(Math.min(slot.width, slot.height) * 0.058))
      );
      ctx.font = `600 ${fontSize}px Arial, Helvetica, sans-serif`;
      const textWidth = ctx.measureText(slotLabel).width;
      const pillW = Math.min(slot.width - 16, textWidth + 22);
      const pillH = fontSize + 14;
      const pillX = slot.x + 10;
      const pillY = slot.y + slot.height - pillH - 10;
      ctx.fillStyle = "rgba(255, 248, 250, 0.9)";
      traceRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(213, 139, 165, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#5c434c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(slotLabel, pillX + pillW / 2, pillY + pillH / 2, pillW - 12);
      ctx.restore();
    }

    ctx.restore();
  }

  // 3. Template foreground motifs & PRETTY signature
  drawForegroundDecorations(ctx, config, geometry);

  // 3b. Optional Stage 13 Group header title & subtitle
  if (
    options?.groupOverlay?.enabled &&
    options.groupOverlay.showGroupHeader &&
    options.groupOverlay.groupName?.trim()
  ) {
    ctx.save();
    const title = options.groupOverlay.groupName.trim();
    const sub = options.groupOverlay.groupSubtitle?.trim() ?? "";
    const titleY = Math.max(26, geometry.paddingTop * 0.42);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = darkBg ? "#fff5f8" : "#5c434c";
    ctx.font = '700 28px Georgia, Cambria, "Times New Roman", serif';
    ctx.fillText(title, geometry.canvasWidth / 2, titleY, geometry.canvasWidth - 64);
    if (sub) {
      ctx.fillStyle = darkBg ? "rgba(255, 240, 246, 0.78)" : "#946f7c";
      ctx.font = "500 15px Arial, Helvetica, sans-serif";
      ctx.fillText(
        sub,
        geometry.canvasWidth / 2,
        titleY + 22,
        geometry.canvasWidth - 80
      );
    }
    ctx.restore();
  }

  // 4. Overall composition stickers
  if (options?.compositionStickers && options.compositionStickers.length > 0) {
    drawStickersToContext(
      ctx,
      options.compositionStickers,
      options.uploadedStickerAssets ?? [],
      options.decodedStickerImages ?? new Map(),
      0,
      0,
      geometry.canvasWidth,
      geometry.canvasHeight,
      0.18
    );
  }

  // 5. Overall composition text layers
  if (
    options?.compositionTextLayers &&
    options.compositionTextLayers.length > 0
  ) {
    drawTextLayersToContext(
      ctx,
      options.compositionTextLayers,
      0,
      0,
      geometry.canvasWidth,
      geometry.canvasHeight
    );
  }

  ctx.restore();
  return geometry;
}
