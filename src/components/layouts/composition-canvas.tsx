"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useStickerImageCache } from "@/hooks/use-sticker-image-cache";
import {
  getParticipantLabelForPhoto,
  useGroupStore,
} from "@/lib/group-store";
import {
  computeCompositionGeometry,
  getLayoutDefinition,
  renderCompositionToCanvas,
  type RenderablePhotoSource,
} from "@/lib/layout-engine";
import { usePhotoEditStore } from "@/lib/photo-edit-store";
import { useStickerStore } from "@/lib/sticker-store";
import { useTextStore } from "@/lib/text-store";
import type { FreeformSlotSpec, LayoutCustomization } from "@/types/layout";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PlacedSticker } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export interface CompositionCanvasProps {
  customization: LayoutCustomization;
  availablePhotos: readonly CapturedPhoto[];
  resolvedSlotPhotos: readonly (CapturedPhoto | null)[];
  freeformSlots?: readonly FreeformSlotSpec[];
  scale?: number;
  maxHeightClassName?: string;
}

const EMPTY_STICKERS: readonly PlacedSticker[] = [];
const EMPTY_TEXT_LAYERS: readonly PlacedTextLayer[] = [];

/**
 * Shared HTML5 Canvas composition view with per-photo decoded HTMLImageElement
 * caching, sticker image caching, and rAF-throttled redraws.
 * Reused by both `/camera` (Live Layouts) and `/editor` (Layout & Sticker Studio).
 */
export function CompositionCanvas({
  customization,
  availablePhotos,
  resolvedSlotPhotos,
  freeformSlots,
  scale = 0.6,
  maxHeightClassName = "max-h-[68vh]",
}: CompositionCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const pendingIdsRef = useRef<Set<string>>(new Set());
  const [imageLoadTick, setImageLoadTick] = useState<number>(0);
  const [fontsLoadedTick, setFontsLoadedTick] = useState<number>(0);

  const { records: editRecords } = usePhotoEditStore();
  const { scopes: stickerScopes, uploadedAssets } = useStickerStore();
  const { scopes: textScopes } = useTextStore();
  const groupState = useGroupStore();

  const compositionStickers =
    stickerScopes.composition?.present ?? EMPTY_STICKERS;
  const compositionTextLayers =
    textScopes.composition?.present ?? EMPTY_TEXT_LAYERS;

  useEffect(() => {
    let active = true;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) {
          setFontsLoadedTick((prev) => prev + 1);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  // Gather all stickers referenced on the composition or any resolved slot photo
  const allReferencedStickers = useMemo(() => {
    const combined: PlacedSticker[] = [...compositionStickers];
    for (const photo of resolvedSlotPhotos) {
      if (!photo) continue;
      const photoStickers = stickerScopes[`photo:${photo.id}`]?.present;
      if (photoStickers && photoStickers.length > 0) {
        combined.push(...photoStickers);
      }
    }
    return combined;
  }, [compositionStickers, resolvedSlotPhotos, stickerScopes]);

  const { decodedMapRef: stickerImageCacheRef, decodeRevision } =
    useStickerImageCache(allReferencedStickers, uploadedAssets);

  const layoutDef = getLayoutDefinition(customization.layoutId);
  const geometry = useMemo(
    () => computeCompositionGeometry(customization, freeformSlots),
    [customization, freeformSlots]
  );

  // Decode newly captured photos once and retain unchanged HTMLImageElements in cache
  useEffect(() => {
    let cancelled = false;
    const cache = imageCacheRef.current;
    const pending = pendingIdsRef.current;
    const validIds = new Set(availablePhotos.map((p) => p.id));

    for (const cachedId of cache.keys()) {
      if (!validIds.has(cachedId)) {
        cache.delete(cachedId);
      }
    }
    for (const pendingId of pending.keys()) {
      if (!validIds.has(pendingId)) {
        pending.delete(pendingId);
      }
    }

    for (const photo of availablePhotos) {
      if (cache.has(photo.id) || pending.has(photo.id)) {
        continue;
      }

      pending.add(photo.id);
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        pending.delete(photo.id);
        if (cancelled) return;
        cache.set(photo.id, img);
        setImageLoadTick((prev) => prev + 1);
      };
      img.onerror = () => {
        pending.delete(photo.id);
        if (cancelled) return;
        setImageLoadTick((prev) => prev + 1);
      };
      img.src = photo.objectUrl;
    }

    return () => {
      cancelled = true;
    };
  }, [availablePhotos]);

  // Redraw canvas only when layout settings, slot photos, edits, or stickers change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      const cache = imageCacheRef.current;
      const slotSources: (RenderablePhotoSource | null)[] =
        resolvedSlotPhotos.map((photo) => {
          if (!photo) {
            return null;
          }
          const decoded = cache.get(photo.id);
          if (!decoded || !decoded.complete || decoded.naturalWidth === 0) {
            return null;
          }
          return {
            id: photo.id,
            image: decoded,
            width: decoded.naturalWidth || photo.width,
            height: decoded.naturalHeight || photo.height,
            edit: editRecords[photo.id]?.present ?? null,
            stickers: stickerScopes[`photo:${photo.id}`]?.present ?? EMPTY_STICKERS,
            textLayers:
              textScopes[`photo:${photo.id}`]?.present ?? EMPTY_TEXT_LAYERS,
          };
        });

      renderCompositionToCanvas(canvas, customization, slotSources, {
        scale,
        freeformSlots:
          customization.mode === "playground" ? freeformSlots : undefined,
        compositionStickers,
        compositionTextLayers,
        uploadedStickerAssets: uploadedAssets,
        decodedStickerImages: stickerImageCacheRef.current,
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
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    customization,
    freeformSlots,
    resolvedSlotPhotos,
    scale,
    imageLoadTick,
    fontsLoadedTick,
    editRecords,
    stickerScopes,
    textScopes,
    compositionStickers,
    compositionTextLayers,
    uploadedAssets,
    decodeRevision,
    stickerImageCacheRef,
    groupState,
  ]);

  // Release image cache references on final unmount
  useEffect(() => {
    const cache = imageCacheRef.current;
    const pending = pendingIdsRef.current;
    return () => {
      cache.clear();
      pending.clear();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`${layoutDef.name} ${customization.orientation} photo composition preview`}
      style={{
        aspectRatio: `${geometry.canvasWidth} / ${geometry.canvasHeight}`,
      }}
      className={`mx-auto block h-auto ${maxHeightClassName} w-auto max-w-full rounded-lg shadow-2xl shadow-[#b992a0]/40 transition-all duration-200`}
    />
  );
}
