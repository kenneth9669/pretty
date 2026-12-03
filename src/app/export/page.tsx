"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { StudioBrandMark } from "@/components/ui/studio-doodles";
import { ExportPreview } from "@/components/export/export-preview";
import { ExportSettingsPanel } from "@/components/export/export-settings-panel";
import {
  computeExportDimensions,
  exportCompositionToBlob,
  generateExportFilename,
  loadExportAssets,
  triggerBrowserBlobDownload,
} from "@/lib/export/export-engine";
import {
  getParticipantLabelForPhoto,
  useGroupStore,
} from "@/lib/group-store";
import { getLayoutDefinition } from "@/lib/layout-engine";
import {
  resolveFreeformSlotPhotos,
  resolveSlotPhotos,
  useLayoutSessionStore,
} from "@/lib/layout-session-store";
import { usePhotoEditStore } from "@/lib/photo-edit-store";
import { usePhotoSessionStore } from "@/lib/photo-session-store";
import { clearCompletedCaptureSession } from "@/lib/session-cleanup";
import { useStickerStore } from "@/lib/sticker-store";
import { useTextStore } from "@/lib/text-store";
import { DEFAULT_EXPORT_SETTINGS, type ExportSettings } from "@/types/export";
import type { CapturedPhoto } from "@/types/photo-booth";
import type { PhotoEditState } from "@/types/photo-edit";
import type { PlacedSticker } from "@/types/stickers";
import type { PlacedTextLayer } from "@/types/text";

export default function ExportPage() {
  const router = useRouter();
  const { slots } = usePhotoSessionStore();
  const { customization, slotPhotoIds, freeformSlots } =
    useLayoutSessionStore();
  const { records: editRecords } = usePhotoEditStore();
  const { scopes: stickerScopes, uploadedAssets } = useStickerStore();
  const { scopes: textScopes } = useTextStore();
  const groupState = useGroupStore();

  const [exportSettings, setExportSettings] = useState<ExportSettings>(
    DEFAULT_EXPORT_SETTINGS
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastDownloadedName, setLastDownloadedName] = useState<string | null>(
    null
  );

  const availablePhotos = useMemo(
    () => slots.filter((photo): photo is CapturedPhoto => photo !== null),
    [slots]
  );

  const activeLayoutDef = getLayoutDefinition(customization.layoutId);

  const resolvedSlotPhotos = useMemo(() => {
    if (customization.mode === "playground") {
      return resolveFreeformSlotPhotos(availablePhotos, freeformSlots);
    }
    return resolveSlotPhotos(
      availablePhotos,
      activeLayoutDef.slotCount,
      slotPhotoIds
    );
  }, [
    activeLayoutDef.slotCount,
    availablePhotos,
    customization.mode,
    freeformSlots,
    slotPhotoIds,
  ]);

  const dimensions = useMemo(
    () =>
      computeExportDimensions(
        customization,
        exportSettings,
        customization.mode === "playground" ? freeformSlots : undefined
      ),
    [customization, exportSettings, freeformSlots]
  );

  const filename = useMemo(
    () => generateExportFilename(customization.layoutId, exportSettings.format),
    [customization.layoutId, exportSettings.format]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<ExportSettings>) => {
      setExportError(null);
      setExportSettings((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleDownload = useCallback(async () => {
    if (availablePhotos.length === 0 || isExporting) {
      return;
    }

    setIsExporting(true);
    setExportError(null);
    setLastDownloadedName(null);

    try {
      const compositionStickers = stickerScopes.composition?.present ?? [];
      const compositionTextLayers = textScopes.composition?.present ?? [];

      const allReferencedStickers: PlacedSticker[] = [...compositionStickers];
      const photoEdits: Record<string, PhotoEditState | undefined> = {};
      const photoStickers: Record<string, readonly PlacedSticker[] | undefined> =
        {};
      const photoTextLayers: Record<
        string,
        readonly PlacedTextLayer[] | undefined
      > = {};

      for (const photo of resolvedSlotPhotos) {
        if (!photo) continue;
        photoEdits[photo.id] = editRecords[photo.id]?.present;
        const pStickers = stickerScopes[`photo:${photo.id}`]?.present;
        photoStickers[photo.id] = pStickers;
        if (pStickers?.length) {
          allReferencedStickers.push(...pStickers);
        }
        photoTextLayers[photo.id] = textScopes[`photo:${photo.id}`]?.present;
      }

      const { decodedPhotos, decodedStickers } = await loadExportAssets(
        resolvedSlotPhotos,
        allReferencedStickers,
        uploadedAssets
      );

      const { blob } = await exportCompositionToBlob({
        layoutConfig: customization,
        freeformSlots:
          customization.mode === "playground" ? freeformSlots : undefined,
        settings: exportSettings,
        resolvedSlotPhotos,
        photoEdits,
        photoStickers,
        photoTextLayers,
        compositionStickers,
        compositionTextLayers,
        uploadedAssets,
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

      const targetName = generateExportFilename(
        customization.layoutId,
        exportSettings.format
      );
      triggerBrowserBlobDownload(blob, targetName);
      setLastDownloadedName(targetName);
      clearCompletedCaptureSession();
      router.push("/camera");
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Export failed. Please try again or choose Standard quality."
      );
    } finally {
      setIsExporting(false);
    }
  }, [
    availablePhotos.length,
    customization,
    editRecords,
    exportSettings,
    freeformSlots,
    isExporting,
    resolvedSlotPhotos,
    stickerScopes,
    textScopes,
    uploadedAssets,
    groupState,
    router,
  ]);

  return (
    <main className="pretty-paper-bg relative min-h-screen overflow-x-hidden text-[#29252d]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#c9e8c5] opacity-35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#f6b8cc] opacity-30 blur-3xl"
      />

      <header className="pretty-page-header relative z-10">
        <div className="flex items-center gap-4">
          <Link href="/" className="transition hover:opacity-85">
            <StudioBrandMark />
          </Link>
          <span
            aria-hidden="true"
            className="hidden text-xs tracking-[0.25em] text-[#b58b9b] md:inline"
          >
            HIGH-RESOLUTION EXPORT ✦
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/editor"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#e8c6d4] bg-white/85 px-4 py-1.5 text-xs font-medium text-[#755460] shadow-2xs transition hover:bg-[#fcecf2]"
          >
            <span aria-hidden="true">←</span>
            <span>Back to Studio</span>
          </Link>
          <Link
            href="/creations"
            className="inline-flex min-h-9 items-center rounded-full border border-[#edd0dc] bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#7d5e69] transition hover:bg-[#fcecf2]"
          >
            Creations
          </Link>
          <Link
            href="/camera"
            className="inline-flex min-h-9 items-center rounded-full border border-[#edd0dc] bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#7d5e69] transition hover:bg-[#fcecf2]"
          >
            Booth
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-9 items-center rounded-full border border-[#edd0dc] bg-white/75 px-3.5 py-1.5 text-xs font-medium text-[#8a6a76] transition hover:bg-[#fcecf2]"
          >
            Home
          </Link>
        </div>
      </header>

      <div className="pretty-page-shell relative z-10">
        {availablePhotos.length === 0 ? (
          <section
            aria-label="No photos ready for export"
            className="mx-auto mt-10 max-w-lg rounded-[2rem] border border-[#f2d6e0] bg-white/90 p-8 text-center shadow-2xl shadow-[#e6c5d2]/30 backdrop-blur-sm sm:p-10"
          >
            <div
              aria-hidden="true"
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fce8f0] text-2xl"
            >
              🎀
            </div>
            <h1 className="mt-4 font-serif text-3xl text-[#654c55]">
              Nothing to export yet
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#987b85]">
              Capture your photos in the PRETTY booth first, customize your
              strip in the studio, and then return here to download high-res PNG
              or JPEG files.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/camera"
                className="rounded-full bg-[#d994ad] px-8 py-3.5 text-xs font-semibold tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:-translate-y-0.5 hover:bg-[#c77d99]"
              >
                Open Camera Booth ♡
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 xl:col-span-8">
              <ExportPreview
                layoutConfig={customization}
                freeformSlots={
                  customization.mode === "playground"
                    ? freeformSlots
                    : undefined
                }
                settings={exportSettings}
                availablePhotos={availablePhotos}
                resolvedSlotPhotos={resolvedSlotPhotos}
                filename={filename}
              />
            </div>

            <div className="lg:col-span-5 xl:col-span-4">
              <ExportSettingsPanel
                settings={exportSettings}
                dimensions={dimensions}
                isExporting={isExporting}
                exportError={exportError}
                lastDownloadedName={lastDownloadedName}
                onChangeSettings={handleUpdateSettings}
                onDownload={() => {
                  void handleDownload();
                }}
              />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
