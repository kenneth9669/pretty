"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StudioBrandMark } from "@/components/ui/studio-doodles";
import { GroupBoothPanel } from "@/components/group/group-booth-panel";
import { LayoutCanvasPreview } from "@/components/editor/layout-canvas-preview";
import { LayoutCustomizer } from "@/components/editor/layout-customizer";
import { PhotoEditControls } from "@/components/editor/photo-edit-controls";
import { PhotoEditorCanvas } from "@/components/editor/photo-editor-canvas";
import { SlotPhotoPicker } from "@/components/editor/slot-photo-picker";
import { CompositionCanvas } from "@/components/layouts/composition-canvas";
import { LayoutSelector } from "@/components/layouts/layout-selector";
import { TemplateSelector } from "@/components/layouts/template-selector";
import { PlaygroundStudioPanel } from "@/components/playground/playground-studio-panel";
import { RandomizerPanel } from "@/components/randomizer/randomizer-panel";
import { StickerStudioPanel } from "@/components/stickers/sticker-studio-panel";
import { TextStudioPanel } from "@/components/text/text-studio-panel";
import { ThemeBrowser } from "@/components/themes/theme-browser";
import { downloadCurrentPhotoStrip } from "@/lib/export/instant-download";
import { useGroupStore } from "@/lib/group-store";
import { getLayoutDefinition } from "@/lib/layout-engine";
import {
  applyLayoutTemplate,
  assignCapturedPhotoToSlot,
  resetSlotAssignments,
  resolveFreeformSlotPhotos,
  resolveSlotPhotos,
  selectLayout,
  selectOrientation,
  setDecorationStyle,
  syncInitialLayoutToCapturedCount,
  updateLayoutCustomization,
  useLayoutSessionStore,
} from "@/lib/layout-session-store";
import {
  applyPhotoFilterPreset,
  beginPhotoEditInteraction,
  canRedoPhotoEdit,
  canUndoPhotoEdit,
  commitPhotoEditInteraction,
  redoPhotoEdit,
  resetAllPhotoEdits,
  resetPhotoCrop,
  resetSinglePhotoAdjustment,
  setPhotoCrop,
  setPhotoEffect,
  setPhotoEffectIntensity,
  setPhotoToneAdjustment,
  undoPhotoEdit,
  usePhotoEditStore,
} from "@/lib/photo-edit-store";
import { usePhotoSessionStore } from "@/lib/photo-session-store";
import {
  canRedoStickers,
  canUndoStickers,
  commitStickerInteraction,
  deletePlacedSticker,
  getStickerScopeKey,
  redoStickers,
  undoStickers,
  useStickerStore,
} from "@/lib/sticker-store";
import {
  canRedoTextLayers,
  canUndoTextLayers,
  commitTextInteraction,
  deleteTextLayer,
  getTextScopeKey,
  redoTextLayers,
  undoTextLayers,
  useTextStore,
} from "@/lib/text-store";
import {
  applyThemePack,
  revertThemePack,
  useThemeStore,
} from "@/lib/themes/theme-store";
import {
  flushAutoDraftNow,
  retryDraftSave,
  saveCreationManually,
  scheduleAutoDraftSave,
  setActiveCreationName,
  useDraftStore,
} from "@/lib/persistence/draft-store";
import {
  lockAllRandomizerElements,
  quickCreate,
  randomizeEverything,
  restoreRandomizerHistoryEntry,
  shuffleSingleElement,
  surpriseMe,
  toggleRandomizerLock,
  undoLastRandomization,
  unlockAllRandomizerElements,
  useRandomizerStore,
} from "@/lib/randomizer/randomizer-store";
import type { CapturedPhoto } from "@/types/photo-booth";
import { DEFAULT_PHOTO_EDIT_STATE } from "@/types/photo-edit";
import type { PlacedSticker, StickerTargetScope } from "@/types/stickers";
import type { PlacedTextLayer, TextTargetScope } from "@/types/text";

type EditorPanelTab =
  | "group"
  | "randomizer"
  | "themes"
  | "templates"
  | "layouts"
  | "playground"
  | "edit-photo"
  | "stickers"
  | "text"
  | "customize"
  | "photos";

const EMPTY_STICKERS: readonly PlacedSticker[] = [];
const EMPTY_TEXT_LAYERS: readonly PlacedTextLayer[] = [];

export default function LayoutEditorPage() {
  const { slots } = usePhotoSessionStore();
  const {
    customization,
    slotPhotoIds,
    freeformSlots,
    selectedFreeformSlotId,
    savedArrangements,
    activeSavedId,
  } = useLayoutSessionStore();
  const { records: editRecords } = usePhotoEditStore();
  const {
    scopes: stickerScopes,
    selectedByScope: stickerSelectedByScope,
    uploadedAssets,
    recentStickerIds,
  } = useStickerStore();
  const { scopes: textScopes, selectedByScope: textSelectedByScope } =
    useTextStore();
  const { activeThemeId, revertSnapshot: themeRevertSnapshot } =
    useThemeStore();
  const {
    locks: randomizerLocks,
    history: randomizerHistory,
    lastDirection: randomizerLastDirection,
  } = useRandomizerStore();
  const {
    activeCreationId,
    activeCreationName,
    draftStatus,
    errorMessage: draftErrorMessage,
  } = useDraftStore();
  const groupState = useGroupStore();
  const [instantDownloading, setInstantDownloading] = useState(false);

  const [activeTab, setActiveTab] = useState<EditorPanelTab>("templates");
  const [selectedEditPhotoId, setSelectedEditPhotoId] = useState<string | null>(
    null
  );
  const [returnTabAfterEdit, setReturnTabAfterEdit] =
    useState<Exclude<EditorPanelTab, "edit-photo">>("templates");
  const [stickerScope, setStickerScope] = useState<StickerTargetScope>({
    kind: "composition",
  });
  const [textScope, setTextScope] = useState<TextTargetScope>({
    kind: "composition",
  });

  const availablePhotos = useMemo(
    () => slots.filter((photo): photo is CapturedPhoto => photo !== null),
    [slots]
  );

  useEffect(() => {
    if (availablePhotos.length > 0) {
      syncInitialLayoutToCapturedCount(availablePhotos.length);
    }
  }, [availablePhotos.length]);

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

  // Resolve active photo for Photo Editing tab
  const activeEditingPhotoIndex = useMemo(() => {
    if (availablePhotos.length === 0) {
      return -1;
    }
    if (!selectedEditPhotoId) {
      return 0;
    }
    const foundIndex = availablePhotos.findIndex(
      (p) => p.id === selectedEditPhotoId
    );
    return foundIndex === -1 ? 0 : foundIndex;
  }, [availablePhotos, selectedEditPhotoId]);

  const activeEditingPhoto =
    activeEditingPhotoIndex >= 0
      ? availablePhotos[activeEditingPhotoIndex]
      : null;

  const activePhotoEditState = activeEditingPhoto
    ? (editRecords[activeEditingPhoto.id]?.present ?? DEFAULT_PHOTO_EDIT_STATE)
    : DEFAULT_PHOTO_EDIT_STATE;

  const canUndoCurrent = activeEditingPhoto
    ? Boolean(editRecords[activeEditingPhoto.id]) &&
      canUndoPhotoEdit(activeEditingPhoto.id)
    : false;
  const canRedoCurrent = activeEditingPhoto
    ? Boolean(editRecords[activeEditingPhoto.id]) &&
      canRedoPhotoEdit(activeEditingPhoto.id)
    : false;

  // Resolve valid sticker scope
  const effectiveStickerScope: StickerTargetScope = useMemo(() => {
    if (
      stickerScope.kind === "photo" &&
      availablePhotos.some((p) => p.id === stickerScope.photoId)
    ) {
      return stickerScope;
    }
    return { kind: "composition" };
  }, [availablePhotos, stickerScope]);

  const stickerScopeKey = getStickerScopeKey(effectiveStickerScope);
  const activePlacedStickers =
    stickerScopes[stickerScopeKey]?.present ?? EMPTY_STICKERS;
  const activeSelectedStickerId =
    stickerSelectedByScope[stickerScopeKey] ?? null;

  const canUndoStickerScope =
    Boolean(stickerScopes[stickerScopeKey]) &&
    canUndoStickers(effectiveStickerScope);
  const canRedoStickerScope =
    Boolean(stickerScopes[stickerScopeKey]) &&
    canRedoStickers(effectiveStickerScope);

  const stickerTargetPhotoIndex =
    effectiveStickerScope.kind === "photo"
      ? availablePhotos.findIndex((p) => p.id === effectiveStickerScope.photoId)
      : -1;
  const stickerTargetPhoto =
    stickerTargetPhotoIndex >= 0
      ? availablePhotos[stickerTargetPhotoIndex]
      : null;

  // Resolve valid text scope
  const effectiveTextScope: TextTargetScope = useMemo(() => {
    if (
      textScope.kind === "photo" &&
      availablePhotos.some((p) => p.id === textScope.photoId)
    ) {
      return textScope;
    }
    return { kind: "composition" };
  }, [availablePhotos, textScope]);

  const textScopeKey = getTextScopeKey(effectiveTextScope);
  const activeTextLayers =
    textScopes[textScopeKey]?.present ?? EMPTY_TEXT_LAYERS;
  const activeSelectedTextLayerId =
    textSelectedByScope[textScopeKey] ?? null;

  const canUndoTextScope =
    Boolean(textScopes[textScopeKey]) && canUndoTextLayers(effectiveTextScope);
  const canRedoTextScope =
    Boolean(textScopes[textScopeKey]) && canRedoTextLayers(effectiveTextScope);

  const textTargetPhotoIndex =
    effectiveTextScope.kind === "photo"
      ? availablePhotos.findIndex((p) => p.id === effectiveTextScope.photoId)
      : -1;
  const textTargetPhoto =
    textTargetPhotoIndex >= 0 ? availablePhotos[textTargetPhotoIndex] : null;

  const openPhotoEditor = useCallback(
    (photoId: string) => {
      if (activeTab !== "edit-photo") {
        setReturnTabAfterEdit(activeTab);
      }
      if (activeEditingPhoto) {
        commitPhotoEditInteraction(activeEditingPhoto.id);
      }
      setSelectedEditPhotoId(photoId);
      setActiveTab("edit-photo");
    },
    [activeEditingPhoto, activeTab]
  );

  const handleSelectStudioTab = useCallback(
    (tab: EditorPanelTab) => {
      if (activeEditingPhoto && activeTab === "edit-photo") {
        commitPhotoEditInteraction(activeEditingPhoto.id);
      }
      if (activeTab === "stickers") {
        commitStickerInteraction(effectiveStickerScope);
      }
      if (activeTab === "text") {
        commitTextInteraction(effectiveTextScope);
      }
      if (tab !== "edit-photo") {
        setReturnTabAfterEdit(tab);
      } else if (!selectedEditPhotoId && availablePhotos[0]) {
        setSelectedEditPhotoId(availablePhotos[0].id);
      }
      setActiveTab(tab);
    },
    [
      activeEditingPhoto,
      activeTab,
      availablePhotos,
      effectiveStickerScope,
      effectiveTextScope,
      selectedEditPhotoId,
    ]
  );

  const handleFinishEditingPhoto = useCallback(() => {
    if (activeEditingPhoto) {
      commitPhotoEditInteraction(activeEditingPhoto.id);
    }
    setActiveTab(returnTabAfterEdit);
  }, [activeEditingPhoto, returnTabAfterEdit]);

  // Keyboard shortcuts for Undo / Redo & Delete across Filters, Stickers, and Text
  useEffect(() => {
    if (
      activeTab !== "edit-photo" &&
      activeTab !== "stickers" &&
      activeTab !== "text"
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target.tagName === "INPUT" &&
            ["text", "search"].includes((target as HTMLInputElement).type)))
      ) {
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (activeTab === "stickers" && activeSelectedStickerId) {
          event.preventDefault();
          deletePlacedSticker(effectiveStickerScope, activeSelectedStickerId);
          return;
        }
        if (activeTab === "text" && activeSelectedTextLayerId) {
          event.preventDefault();
          deleteTextLayer(effectiveTextScope, activeSelectedTextLayerId);
          return;
        }
      }

      const mod = event.ctrlKey || event.metaKey;
      if (!mod) {
        return;
      }

      const key = event.key.toLowerCase();
      if (activeTab === "edit-photo" && activeEditingPhoto) {
        const photoId = activeEditingPhoto.id;
        if (key === "z" && !event.shiftKey && canUndoPhotoEdit(photoId)) {
          event.preventDefault();
          undoPhotoEdit(photoId);
        } else if (
          (key === "y" || (key === "z" && event.shiftKey)) &&
          canRedoPhotoEdit(photoId)
        ) {
          event.preventDefault();
          redoPhotoEdit(photoId);
        }
      } else if (activeTab === "stickers") {
        if (
          key === "z" &&
          !event.shiftKey &&
          canUndoStickers(effectiveStickerScope)
        ) {
          event.preventDefault();
          undoStickers(effectiveStickerScope);
        } else if (
          (key === "y" || (key === "z" && event.shiftKey)) &&
          canRedoStickers(effectiveStickerScope)
        ) {
          event.preventDefault();
          redoStickers(effectiveStickerScope);
        }
      } else if (activeTab === "text") {
        if (
          key === "z" &&
          !event.shiftKey &&
          canUndoTextLayers(effectiveTextScope)
        ) {
          event.preventDefault();
          undoTextLayers(effectiveTextScope);
        } else if (
          (key === "y" || (key === "z" && event.shiftKey)) &&
          canRedoTextLayers(effectiveTextScope)
        ) {
          event.preventDefault();
          redoTextLayers(effectiveTextScope);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    activeEditingPhoto,
    activeSelectedStickerId,
    activeSelectedTextLayerId,
    activeTab,
    effectiveStickerScope,
    effectiveTextScope,
  ]);

  useEffect(() => {
    if (availablePhotos.length === 0) {
      return;
    }
    scheduleAutoDraftSave();
  }, [
    availablePhotos.length,
    customization,
    freeformSlots,
    slotPhotoIds,
    editRecords,
    stickerScopes,
    textScopes,
    activeThemeId,
    groupState,
  ]);

  useEffect(() => {
    const handlePageHide = () => {
      void flushAutoDraftNow();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

  const showIndividualStickerStage =
    activeTab === "stickers" &&
    effectiveStickerScope.kind === "photo" &&
    stickerTargetPhoto !== null;

  const showIndividualTextStage =
    activeTab === "text" &&
    effectiveTextScope.kind === "photo" &&
    textTargetPhoto !== null;

  return (
    <main className="pretty-paper-bg relative min-h-screen overflow-x-hidden text-[#29252d]">
      {/* Soft pastel decorative background blurs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#f6b8cc] opacity-30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#c8b5f5] opacity-30 blur-3xl"
      />

      {/* Top Navigation */}
      <header className="pretty-page-header relative z-10">
        <div className="flex items-center gap-4">
          <Link href="/" className="transition hover:opacity-85">
            <StudioBrandMark />
          </Link>
          <span
            aria-hidden="true"
            className="hidden text-xs tracking-[0.25em] text-[#b58b9b] md:inline"
          >
            CREATIVE PHOTO STUDIO ✦
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/camera"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#e8c6d4] bg-white/85 px-4 py-1.5 text-xs font-medium text-[#755460] shadow-2xs transition hover:bg-[#fcecf2]"
          >
            <span aria-hidden="true">←</span>
            <span>Back to Booth</span>
          </Link>
          <Link
            href="/creations"
            onClick={() => {
              void flushAutoDraftNow();
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#e8c6d4] bg-white/85 px-4 py-1.5 text-xs font-medium text-[#755460] shadow-2xs transition hover:bg-[#fcecf2]"
          >
            <span>Creations</span>
          </Link>
          {availablePhotos.length > 0 && (
            <>
              <input
                type="text"
                value={activeCreationName}
                onChange={(e) => setActiveCreationName(e.target.value)}
                aria-label="Creation name"
                placeholder="Untitled Creation"
                className="h-9 w-36 rounded-full border border-[#edd0dc] bg-white/90 px-3 text-xs font-medium text-[#5c434c] placeholder:text-[#b496a1] focus:border-[#d58ba5] focus:outline-none sm:w-44"
              />
              <button
                type="button"
                disabled={draftStatus === "saving"}
                onClick={() => {
                  void saveCreationManually(activeCreationName, {
                    saveAsCopy: false,
                  });
                }}
                className="inline-flex min-h-9 items-center rounded-full border border-[#d994ad] bg-[#fff5f8] px-3.5 py-1.5 text-xs font-semibold text-[#8c4b64] transition hover:bg-[#fceaf1] disabled:opacity-50"
              >
                {activeCreationId ? "Save" : "Save Creation"}
              </button>
              {activeCreationId ? (
                <button
                  type="button"
                  disabled={draftStatus === "saving"}
                  onClick={() => {
                    void saveCreationManually(undefined, { saveAsCopy: true });
                  }}
                  className="inline-flex min-h-9 items-center rounded-full border border-[#e8c6d4] bg-white/85 px-3 py-1.5 text-xs font-medium text-[#755460] transition hover:bg-[#fcecf2] disabled:opacity-50"
                >
                  Save a Copy
                </button>
              ) : null}
              {draftStatus === "saving" ? (
                <span className="text-[11px] font-medium text-[#9c7b87]">
                  Saving…
                </span>
              ) : draftStatus === "saved" ? (
                <span className="text-[11px] font-medium text-[#6f8a6e]">
                  Saved locally
                </span>
              ) : draftStatus === "error" ? (
                <button
                  type="button"
                  onClick={() => {
                    void retryDraftSave();
                  }}
                  title={draftErrorMessage ?? "Failed to save locally"}
                  className="rounded-full border border-[#e5a1b3] bg-[#fff1f4] px-2.5 py-1 text-[11px] font-semibold text-[#8f3850]"
                >
                  Save failed · Retry
                </button>
              ) : null}
              <Link
                href="/export"
                onClick={() => {
                  void flushAutoDraftNow();
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#d994ad] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#c77d99]"
              >
                <span>Export &amp; Download</span>
                <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
          <Link
            href="/"
            className="inline-flex min-h-9 items-center rounded-full border border-[#edd0dc] bg-white/75 px-3.5 py-1.5 text-xs font-medium text-[#8a6a76] transition hover:bg-[#fcecf2]"
          >
            Home
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <div className="pretty-page-shell relative z-10">
        {availablePhotos.length === 0 ? (
          /* Graceful Empty / Expired Session State */
          <section
            aria-label="No captured photos in session"
            className="mx-auto mt-10 max-w-lg rounded-[2rem] border border-[#f2d6e0] bg-white/90 p-8 text-center shadow-2xl shadow-[#e6c5d2]/30 backdrop-blur-sm sm:p-10"
          >
            <div
              aria-hidden="true"
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fce8f0] text-2xl"
            >
              🎀
            </div>
            <h1 className="mt-4 font-serif text-3xl text-[#654c55]">
              No photos in this session yet
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#987b85]">
              Capture your photos in the PRETTY booth first, then return here to
              try templates, retouch shots, add stickers, and style typography.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/camera"
                className="rounded-full bg-[#d994ad] px-8 py-3.5 text-xs font-semibold tracking-wide text-white shadow-md shadow-[#e8c4d1]/60 transition hover:-translate-y-0.5 hover:bg-[#c77d99]"
              >
                Open Camera Booth ♡
              </Link>
              <Link
                href="/"
                className="rounded-full border border-[#edd0dc] bg-[#fff8fa] px-6 py-3.5 text-xs font-medium text-[#7c5c68] transition hover:bg-[#fcecf2]"
              >
                Return Home
              </Link>
            </div>
          </section>
        ) : (
          /* Active Layout, Filter, Sticker & Typography Studio */
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left / Sticky Column: Stage Preview */}
            <div className="space-y-5 lg:sticky lg:top-6 lg:col-span-7">
              {activeTab === "edit-photo" && activeEditingPhoto ? (
                <>
                  <PhotoEditorCanvas
                    availablePhotos={availablePhotos}
                    selectedPhoto={activeEditingPhoto}
                    selectedPhotoIndex={activeEditingPhotoIndex}
                    customization={customization}
                    canUndo={canUndoCurrent}
                    canRedo={canRedoCurrent}
                    onSelectPhotoId={(id) => {
                      commitPhotoEditInteraction(activeEditingPhoto.id);
                      setSelectedEditPhotoId(id);
                    }}
                    onUndo={() => {
                      undoPhotoEdit(activeEditingPhoto.id);
                    }}
                    onRedo={() => {
                      redoPhotoEdit(activeEditingPhoto.id);
                    }}
                    onResetAll={() => {
                      resetAllPhotoEdits(activeEditingPhoto.id);
                    }}
                    onDone={handleFinishEditingPhoto}
                  />

                  <section
                    aria-label="Live strip composition preview"
                    className="rounded-3xl border border-[#f2d6e0] bg-white/85 p-4 shadow-lg shadow-[#e6c5d2]/20 backdrop-blur-sm"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-serif text-base text-[#654c55]">
                        Live Strip Composition
                      </span>
                      <span className="text-xs text-[#9c7b87]">
                        Updates simultaneously as you edit
                      </span>
                    </div>
                    <div className="flex items-center justify-center rounded-2xl border border-[#f5dfe7] bg-[#fff9fb] p-3">
                      <CompositionCanvas
                        customization={customization}
                        availablePhotos={availablePhotos}
                        resolvedSlotPhotos={resolvedSlotPhotos}
                        freeformSlots={
                          customization.mode === "playground"
                            ? freeformSlots
                            : undefined
                        }
                        scale={0.45}
                        maxHeightClassName="max-h-[30vh]"
                      />
                    </div>
                  </section>
                </>
              ) : showIndividualStickerStage && stickerTargetPhoto ? (
                <>
                  <PhotoEditorCanvas
                    availablePhotos={availablePhotos}
                    selectedPhoto={stickerTargetPhoto}
                    selectedPhotoIndex={stickerTargetPhotoIndex}
                    customization={customization}
                    canUndo={canUndoStickerScope}
                    canRedo={canRedoStickerScope}
                    interactiveStickers
                    onSelectPhotoId={(id) => {
                      commitStickerInteraction(effectiveStickerScope);
                      setStickerScope({ kind: "photo", photoId: id });
                    }}
                    onUndo={() => undoStickers(effectiveStickerScope)}
                    onRedo={() => redoStickers(effectiveStickerScope)}
                    onResetAll={() => {}}
                    onDone={() => setStickerScope({ kind: "composition" })}
                  />

                  <section
                    aria-label="Live strip composition preview"
                    className="rounded-3xl border border-[#f2d6e0] bg-white/85 p-4 shadow-lg shadow-[#e6c5d2]/20 backdrop-blur-sm"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-serif text-base text-[#654c55]">
                        Live Strip Composition
                      </span>
                      <span className="text-xs text-[#9c7b87]">
                        Shot {stickerTargetPhotoIndex + 1} stickers appear on
                        the strip
                      </span>
                    </div>
                    <div className="flex items-center justify-center rounded-2xl border border-[#f5dfe7] bg-[#fff9fb] p-3">
                      <CompositionCanvas
                        customization={customization}
                        availablePhotos={availablePhotos}
                        resolvedSlotPhotos={resolvedSlotPhotos}
                        freeformSlots={
                          customization.mode === "playground"
                            ? freeformSlots
                            : undefined
                        }
                        scale={0.45}
                        maxHeightClassName="max-h-[30vh]"
                      />
                    </div>
                  </section>
                </>
              ) : showIndividualTextStage && textTargetPhoto ? (
                <>
                  <PhotoEditorCanvas
                    availablePhotos={availablePhotos}
                    selectedPhoto={textTargetPhoto}
                    selectedPhotoIndex={textTargetPhotoIndex}
                    customization={customization}
                    canUndo={canUndoTextScope}
                    canRedo={canRedoTextScope}
                    interactiveText
                    onSelectPhotoId={(id) => {
                      commitTextInteraction(effectiveTextScope);
                      setTextScope({ kind: "photo", photoId: id });
                    }}
                    onUndo={() => undoTextLayers(effectiveTextScope)}
                    onRedo={() => redoTextLayers(effectiveTextScope)}
                    onResetAll={() => {}}
                    onDone={() => setTextScope({ kind: "composition" })}
                  />

                  <section
                    aria-label="Live strip composition preview"
                    className="rounded-3xl border border-[#f2d6e0] bg-white/85 p-4 shadow-lg shadow-[#e6c5d2]/20 backdrop-blur-sm"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-serif text-base text-[#654c55]">
                        Live Strip Composition
                      </span>
                      <span className="text-xs text-[#9c7b87]">
                        Shot {textTargetPhotoIndex + 1} text appears on the
                        strip
                      </span>
                    </div>
                    <div className="flex items-center justify-center rounded-2xl border border-[#f5dfe7] bg-[#fff9fb] p-3">
                      <CompositionCanvas
                        customization={customization}
                        availablePhotos={availablePhotos}
                        resolvedSlotPhotos={resolvedSlotPhotos}
                        freeformSlots={
                          customization.mode === "playground"
                            ? freeformSlots
                            : undefined
                        }
                        scale={0.45}
                        maxHeightClassName="max-h-[30vh]"
                      />
                    </div>
                  </section>
                </>
              ) : (
                <LayoutCanvasPreview
                  customization={customization}
                  availablePhotos={availablePhotos}
                  resolvedSlotPhotos={resolvedSlotPhotos}
                  freeformSlots={freeformSlots}
                  onSelectPhotoForEdit={openPhotoEditor}
                  interactivePlayground={
                    activeTab === "playground"
                      ? { selectedSlotId: selectedFreeformSlotId }
                      : undefined
                  }
                  interactiveStickers={
                    activeTab === "stickers"
                      ? {
                          stickers: activePlacedStickers,
                          selectedStickerId: activeSelectedStickerId,
                          uploadedAssets,
                        }
                      : undefined
                  }
                  interactiveText={
                    activeTab === "text"
                      ? {
                          layers: activeTextLayers,
                          selectedLayerId: activeSelectedTextLayerId,
                        }
                      : undefined
                  }
                />
              )}
            </div>

            {/* Right Column: Segmented Studio Controls */}
            <div className="space-y-4 pb-20 lg:col-span-5 lg:pb-0">
              {/* Quick Studio Action Bar (Always reachable without scrolling back to header) */}
              <div
                aria-label="Quick studio actions"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f0d4df] bg-white/90 px-3 py-2 shadow-sm shadow-[#e6c5d2]/15"
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => surpriseMe(availablePhotos)}
                    title="Generate a cohesive random composition"
                    className="rounded-full bg-[#fff2f6] px-3 py-1.5 text-xs font-semibold text-[#8c4b64] transition hover:bg-[#fce3ed]"
                  >
                    ✨ Surprise Me
                  </button>
                  {randomizerHistory.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => undoLastRandomization()}
                      title="Undo last randomization"
                      className="rounded-full border border-[#edd0dc] bg-white px-2.5 py-1.5 text-xs font-medium text-[#755762] transition hover:bg-[#fcecf2]"
                    >
                      ↶ Undo Mix
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={draftStatus === "saving"}
                    onClick={() => {
                      void saveCreationManually(activeCreationName, {
                        saveAsCopy: false,
                      });
                    }}
                    title="Save creation locally in browser storage"
                    className="rounded-full border border-[#29252d]/30 bg-white px-3 py-1.5 text-xs font-bold text-[#29252d] transition hover:bg-[#fff09a]/55 disabled:opacity-50"
                  >
                    {draftStatus === "saving"
                      ? "Saving…"
                      : activeCreationId
                        ? "Save"
                        : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={instantDownloading}
                    onClick={async () => {
                      setInstantDownloading(true);
                      try {
                        await downloadCurrentPhotoStrip(resolvedSlotPhotos);
                      } finally {
                        setInstantDownloading(false);
                      }
                    }}
                    title="Download PNG photo strip immediately"
                    className="rounded-full border border-[#29252d] bg-[#c9e8c5] px-3 py-1.5 text-xs font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d] transition hover:-translate-y-0.5 disabled:opacity-50"
                  >
                    {instantDownloading ? "…" : "↓ Download"}
                  </button>
                  <Link
                    href="/export"
                    onClick={() => {
                      void flushAutoDraftNow();
                    }}
                    className="pretty-btn-primary rounded-full px-3.5 py-1.5 text-xs font-bold"
                  >
                    Export →
                  </Link>
                </div>
              </div>

              {/* Studio Control Tabs */}
              <nav
                aria-label="Studio editor sections"
                className="flex flex-wrap gap-1.5 rounded-3xl border-[1.5px] border-[#29252d]/20 bg-white/95 p-2 shadow-[0_4px_0_rgba(41,37,45,0.08)] backdrop-blur-sm"
              >
                {(
                  [
                    { id: "group", label: groupState.enabled ? "Group •" : "Group" },
                    { id: "randomizer", label: "Randomize" },
                    { id: "themes", label: "Themes" },
                    { id: "templates", label: "Templates" },
                    { id: "layouts", label: "Layouts" },
                    { id: "playground", label: "Playground" },
                    { id: "edit-photo", label: "Filters" },
                    { id: "stickers", label: "Stickers" },
                    { id: "text", label: "Text" },
                    { id: "customize", label: "Frame" },
                    {
                      id: "photos",
                      label: `Slots (${availablePhotos.length})`,
                    },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectStudioTab(tab.id)}
                      className={`min-h-9 flex-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "border border-[#29252d] bg-[#f6b8cc] text-[#29252d] shadow-[1.5px_1.5px_0_#29252d]"
                          : "text-[#29252d]/75 hover:bg-[#fff09a]/45"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {activeTab === "group" && (
                <GroupBoothPanel
                  groupState={groupState}
                  availablePhotos={availablePhotos}
                  context="editor"
                  onSelectPhotoForEdit={(photoId) => {
                    setSelectedEditPhotoId(photoId);
                    handleSelectStudioTab("edit-photo");
                  }}
                />
              )}

              {activeTab === "randomizer" && (
                <RandomizerPanel
                  locks={randomizerLocks}
                  history={randomizerHistory}
                  lastDirection={randomizerLastDirection}
                  onRandomizeEverything={() => {
                    randomizeEverything(availablePhotos);
                  }}
                  onSurpriseMe={() => {
                    surpriseMe(availablePhotos);
                  }}
                  onQuickCreate={(direction) => {
                    quickCreate(direction, availablePhotos);
                  }}
                  onShuffleElement={(element) => {
                    shuffleSingleElement(element, availablePhotos);
                  }}
                  onToggleLock={(element) => {
                    toggleRandomizerLock(element);
                  }}
                  onLockAll={lockAllRandomizerElements}
                  onUnlockAll={unlockAllRandomizerElements}
                  onUndo={() => {
                    undoLastRandomization();
                  }}
                  onRestoreHistory={(entryId) => {
                    restoreRandomizerHistoryEntry(entryId);
                  }}
                />
              )}

              {activeTab === "themes" && (
                <ThemeBrowser
                  activeThemeId={activeThemeId}
                  canRevert={themeRevertSnapshot !== null}
                  hasExistingOverlays={
                    (stickerScopes["composition"]?.present.length ?? 0) > 0 ||
                    (textScopes["composition"]?.present.length ?? 0) > 0
                  }
                  context="editor"
                  onApplyTheme={(themeId, options) => {
                    applyThemePack(themeId, availablePhotos, options);
                  }}
                  onRevertTheme={() => {
                    revertThemePack();
                  }}
                />
              )}

              {activeTab === "templates" && (
                <div className="space-y-4">
                  <TemplateSelector
                    activeTemplateId={customization.activeTemplateId}
                    onSelectTemplate={applyLayoutTemplate}
                  />
                  <LayoutSelector
                    selectedLayoutId={customization.layoutId}
                    orientation={customization.orientation}
                    availablePhotoCount={availablePhotos.length}
                    onSelectLayout={selectLayout}
                    onSelectOrientation={selectOrientation}
                  />
                </div>
              )}

              {activeTab === "layouts" && (
                <LayoutSelector
                  selectedLayoutId={customization.layoutId}
                  orientation={customization.orientation}
                  availablePhotoCount={availablePhotos.length}
                  onSelectLayout={selectLayout}
                  onSelectOrientation={selectOrientation}
                />
              )}

              {activeTab === "playground" && (
                <PlaygroundStudioPanel
                  customization={customization}
                  freeformSlots={freeformSlots}
                  selectedSlotId={selectedFreeformSlotId}
                  availablePhotos={availablePhotos}
                  resolvedSlotPhotos={resolvedSlotPhotos}
                  savedArrangements={savedArrangements}
                  activeSavedId={activeSavedId}
                />
              )}

              {activeTab === "edit-photo" && activeEditingPhoto && (
                <PhotoEditControls
                  photoIndex={activeEditingPhotoIndex}
                  editState={activePhotoEditState}
                  canUndo={canUndoCurrent}
                  canRedo={canRedoCurrent}
                  onBeginInteraction={() => {
                    beginPhotoEditInteraction(activeEditingPhoto.id);
                  }}
                  onCommitInteraction={() => {
                    commitPhotoEditInteraction(activeEditingPhoto.id);
                  }}
                  onSelectPreset={(presetId) => {
                    applyPhotoFilterPreset(activeEditingPhoto.id, presetId);
                  }}
                  onSelectEffect={(effectId) => {
                    setPhotoEffect(activeEditingPhoto.id, effectId);
                  }}
                  onChangeEffectIntensity={(intensity, transient) => {
                    setPhotoEffectIntensity(activeEditingPhoto.id, intensity, {
                      transient,
                    });
                  }}
                  onChangeAdjustment={(key, value, transient) => {
                    setPhotoToneAdjustment(
                      activeEditingPhoto.id,
                      key,
                      value,
                      { transient }
                    );
                  }}
                  onResetSingleAdjustment={(key) => {
                    resetSinglePhotoAdjustment(activeEditingPhoto.id, key);
                  }}
                  onChangeCrop={(patch, transient) => {
                    setPhotoCrop(activeEditingPhoto.id, patch, { transient });
                  }}
                  onResetCrop={() => {
                    resetPhotoCrop(activeEditingPhoto.id);
                  }}
                  onResetAll={() => {
                    resetAllPhotoEdits(activeEditingPhoto.id);
                  }}
                  onUndo={() => {
                    undoPhotoEdit(activeEditingPhoto.id);
                  }}
                  onRedo={() => {
                    redoPhotoEdit(activeEditingPhoto.id);
                  }}
                  onDone={handleFinishEditingPhoto}
                />
              )}

              {activeTab === "stickers" && (
                <StickerStudioPanel
                  scope={effectiveStickerScope}
                  availablePhotos={availablePhotos}
                  placedStickers={activePlacedStickers}
                  selectedStickerId={activeSelectedStickerId}
                  uploadedAssets={uploadedAssets}
                  recentStickerIds={recentStickerIds}
                  canUndo={canUndoStickerScope}
                  canRedo={canRedoStickerScope}
                  onChangeScope={(nextScope) => {
                    commitStickerInteraction(effectiveStickerScope);
                    setStickerScope(nextScope);
                  }}
                  onUndo={() => undoStickers(effectiveStickerScope)}
                  onRedo={() => redoStickers(effectiveStickerScope)}
                />
              )}

              {activeTab === "text" && (
                <TextStudioPanel
                  scope={effectiveTextScope}
                  availablePhotos={availablePhotos}
                  layers={activeTextLayers}
                  selectedLayerId={activeSelectedTextLayerId}
                  canUndo={canUndoTextScope}
                  canRedo={canRedoTextScope}
                  onChangeScope={(nextScope) => {
                    commitTextInteraction(effectiveTextScope);
                    setTextScope(nextScope);
                  }}
                  onUndo={() => undoTextLayers(effectiveTextScope)}
                  onRedo={() => redoTextLayers(effectiveTextScope)}
                />
              )}

              {activeTab === "customize" && (
                <LayoutCustomizer
                  customization={customization}
                  onChangeSpacing={(spacing) =>
                    updateLayoutCustomization({ spacing })
                  }
                  onChangeCornerRadius={(cornerRadius) =>
                    updateLayoutCustomization({ cornerRadius })
                  }
                  onChangeBackgroundColor={(backgroundColor) =>
                    updateLayoutCustomization({ backgroundColor })
                  }
                  onChangeBorderEnabled={(borderEnabled) =>
                    updateLayoutCustomization({ borderEnabled })
                  }
                  onChangeBorderWidth={(borderWidth) =>
                    updateLayoutCustomization({ borderWidth })
                  }
                  onChangeBorderColor={(borderColor) =>
                    updateLayoutCustomization({ borderColor })
                  }
                  onChangeDecoration={setDecorationStyle}
                />
              )}

              {activeTab === "photos" && (
                <SlotPhotoPicker
                  availablePhotos={availablePhotos}
                  resolvedSlotPhotos={resolvedSlotPhotos}
                  onAssignPhotoToSlot={(slotIndex, photoId) =>
                    assignCapturedPhotoToSlot(
                      slotIndex,
                      photoId,
                      availablePhotos
                    )
                  }
                  onResetAssignments={resetSlotAssignments}
                  onEditPhoto={openPhotoEditor}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Sticky Bottom Action Bar (prevents scrolling back to top on small screens) */}
      {availablePhotos.length > 0 ? (
        <div
          aria-label="Mobile quick actions"
          className="pretty-mobile-dock"
        >
          <button
            type="button"
            disabled={draftStatus === "saving"}
            onClick={() => {
              void saveCreationManually(activeCreationName, {
                saveAsCopy: false,
              });
            }}
            className="min-h-10 rounded-full border border-[#29252d]/30 bg-white px-3.5 py-2 text-xs font-bold text-[#29252d]"
          >
            {draftStatus === "saving" ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={instantDownloading}
            onClick={async () => {
              setInstantDownloading(true);
              try {
                await downloadCurrentPhotoStrip(resolvedSlotPhotos);
              } finally {
                setInstantDownloading(false);
              }
            }}
            className="min-h-10 flex-1 rounded-full border-[1.5px] border-[#29252d] bg-[#c9e8c5] px-3 py-2 text-xs font-bold text-[#29252d] shadow-[1.5px_1.5px_0_#29252d]"
          >
            {instantDownloading ? "Exporting…" : "↓ Download"}
          </button>
          <Link
            href="/export"
            onClick={() => {
              void flushAutoDraftNow();
            }}
            className="pretty-btn-primary inline-flex min-h-10 items-center justify-center rounded-full px-4 py-2 text-xs font-bold"
          >
            Export →
          </Link>
        </div>
      ) : null}
    </main>
  );
}
