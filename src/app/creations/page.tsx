"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { StudioBrandMark } from "@/components/ui/studio-doodles";
import { CreationCard } from "@/components/creations/creation-card";
import {
  deleteCreation,
  duplicateCreation,
  listSavedCreations,
  loadCreationById,
  renameCreation,
} from "@/lib/persistence/creations-repository";
import { estimateBrowserStorageQuota } from "@/lib/persistence/db";
import { openCreationFromStorage } from "@/lib/persistence/draft-store";
import {
  ACTIVE_DRAFT_ID,
  type CreationListItem,
  type CreationSortOrder,
  type StorageQuotaInfo,
} from "@/types/persistence";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export default function CreationsGalleryPage() {
  const router = useRouter();
  const [items, setItems] = useState<CreationListItem[]>([]);
  const [activeDraft, setActiveDraft] = useState<CreationListItem | null>(null);
  const [sortBy, setSortBy] = useState<CreationSortOrder>("recent");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);

  const fetchGalleryData = useCallback(async () => {
    const [list, draftLoaded, quotaInfo] = await Promise.all([
      listSavedCreations({ sortBy, query, includeDraft: false }),
      loadCreationById(ACTIVE_DRAFT_ID),
      estimateBrowserStorageQuota(),
    ]);
    return { list, draftLoaded, quotaInfo };
  }, [query, sortBy]);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { list, draftLoaded, quotaInfo } = await fetchGalleryData();
      setItems(list);
      setActiveDraft(
        draftLoaded
          ? {
              id: draftLoaded.record.id,
              isDraft: true,
              name: draftLoaded.record.name,
              createdAt: draftLoaded.record.createdAt,
              updatedAt: draftLoaded.record.updatedAt,
              photoCount: draftLoaded.record.photoCount,
              layoutSummary: draftLoaded.record.layoutSummary,
              themeId: draftLoaded.record.themeId,
              thumbnailDataUrl: draftLoaded.record.thumbnailDataUrl,
            }
          : null
      );
      setQuota(quotaInfo);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to read locally saved creations."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchGalleryData]);

  useEffect(() => {
    let active = true;
    fetchGalleryData()
      .then(({ list, draftLoaded, quotaInfo }) => {
        if (!active) return;
        setItems(list);
        setActiveDraft(
          draftLoaded
            ? {
                id: draftLoaded.record.id,
                isDraft: true,
                name: draftLoaded.record.name,
                createdAt: draftLoaded.record.createdAt,
                updatedAt: draftLoaded.record.updatedAt,
                photoCount: draftLoaded.record.photoCount,
                layoutSummary: draftLoaded.record.layoutSummary,
                themeId: draftLoaded.record.themeId,
                thumbnailDataUrl: draftLoaded.record.thumbnailDataUrl,
              }
            : null
        );
        setQuota(quotaInfo);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to read locally saved creations."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchGalleryData]);

  const handleOpen = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const ok = await openCreationFromStorage(id);
      if (!ok) {
        setError("That creation could not be found in local storage.");
        setBusyId(null);
        return;
      }
      router.push("/editor");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reopen creation."
      );
      setBusyId(null);
    }
  };

  const handleRename = async (id: string, newName: string) => {
    setBusyId(id);
    try {
      await renameCreation(id, newName);
      await loadGallery();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    setBusyId(id);
    try {
      await duplicateCreation(id);
      await loadGallery();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Duplication failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteCreation(id);
      await loadGallery();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="pretty-paper-bg relative min-h-screen overflow-x-hidden text-[#29252d]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#fff09a] opacity-35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#f6b8cc] opacity-30 blur-3xl"
      />

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <div className="flex items-center gap-4">
          <Link href="/" className="transition hover:opacity-85">
            <StudioBrandMark />
          </Link>
          <span className="hidden rounded-full border border-[#29252d]/20 bg-white/80 px-3 py-0.5 text-[11px] font-semibold tracking-[0.18em] text-[#29252d]/75 md:inline-block">
            SAVED CREATIONS
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/editor"
            className="rounded-full border border-[#e8c6d4] bg-white/85 px-4 py-2 text-xs font-medium text-[#755460] shadow-2xs transition hover:bg-[#fcecf2]"
          >
            Back to Studio
          </Link>
          <Link
            href="/camera"
            className="rounded-full bg-[#d994ad] px-5 py-2 text-xs font-semibold text-white shadow-md shadow-[#e6c5d2]/40 transition hover:bg-[#c77d99]"
          >
            + New Photo Session
          </Link>
        </div>
      </header>

      <div className="relative z-10 mx-auto max-w-6xl space-y-6 px-5 pb-14 sm:px-8">
        {/* Title & Privacy Notice */}
        <section className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-[#f2d6e0] bg-white/85 p-6 shadow-xl shadow-[#e6c5d2]/20 backdrop-blur-sm">
          <div className="space-y-1.5">
            <h1 className="font-serif text-3xl text-[#5c434c]">
              Your Saved Creations
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-[#8d6e79]">
              All drafts and saved creations stay 100% locally inside this
              browser&apos;s IndexedDB storage. Clearing browser site data may
              permanently remove them.
            </p>
          </div>

          {quota?.supported ? (
            <div
              className={`rounded-2xl border px-4 py-2.5 text-xs ${
                quota.nearLimit
                  ? "border-[#e5a1b3] bg-[#fff2f5] text-[#8f3850]"
                  : "border-[#f0dce4] bg-[#fff9fb] text-[#755762]"
              }`}
            >
              <p className="font-semibold">
                Local Storage: {formatBytes(quota.usageBytes)} used (
                {quota.percentUsed}%)
              </p>
              {quota.nearLimit ? (
                <p className="mt-0.5 text-[11px]">
                  Storage is nearly full — delete unused creations to free space.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Active Working Draft Banner */}
        {activeDraft && activeDraft.photoCount > 0 ? (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-[1.5px] border-[#29252d] bg-[#fff09a]/55 p-5 shadow-[3px_3px_0_rgba(41,37,45,0.16)]">
            <div className="flex items-center gap-4">
              {activeDraft.thumbnailDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeDraft.thumbnailDataUrl}
                  alt="Latest working draft preview"
                  className="h-16 w-16 rounded-2xl border border-white object-cover shadow-xs"
                />
              ) : null}
              <div>
                <span className="rounded-full bg-[#d58ba5] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                  Auto-Saved Draft
                </span>
                <h2 className="mt-1 font-serif text-lg text-[#5c434c]">
                  Continue your latest working session
                </h2>
                <p className="text-xs text-[#8d6e79]">
                  {activeDraft.photoCount} photos · {activeDraft.layoutSummary}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busyId === activeDraft.id}
              onClick={() => void handleOpen(activeDraft.id)}
              className="rounded-full bg-[#d994ad] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#c77d99]"
            >
              Resume Draft →
            </button>
          </section>
        ) : null}

        {/* Search & Sort Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative flex-1">
            <span className="sr-only">Search saved creations</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search saved creations by name, layout, or theme..."
              className="w-full rounded-full border border-[#edd5df] bg-white px-4 py-2.5 text-xs text-[#5d434d] placeholder:text-[#b2919d] focus:border-[#d58ba5] focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-[#755762]">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CreationSortOrder)}
              aria-label="Sort saved creations"
              className="rounded-full border border-[#edd5df] bg-white px-3.5 py-2 text-xs text-[#5d434d] focus:border-[#d58ba5] focus:outline-none"
            >
              <option value="recent">Recently Modified</option>
              <option value="oldest">Oldest First</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </label>
        </div>

        {/* Error Banner */}
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eab4c2] bg-[#fff1f4] p-4 text-xs text-[#8f3850]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadGallery()}
              className="rounded-full border border-[#d994ad] bg-white px-3.5 py-1 text-xs font-semibold text-[#7a3f50] hover:bg-[#fff8fa]"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Gallery Content */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-3xl border border-[#f2d6e0] bg-white/70"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#ebd0db] bg-white/80 p-12 text-center">
            <p className="font-serif text-2xl text-[#654c55]">
              {query
                ? "No creations match your search"
                : "No saved creations yet"}
            </p>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#947681]">
              {query
                ? "Try clearing your search filter or create a new photo strip."
                : "Capture photos in the booth and click Save in the editor to keep your creations on this device."}
            </p>
            <Link
              href="/camera"
              className="mt-5 inline-block rounded-full bg-[#d994ad] px-6 py-3 text-xs font-semibold text-white shadow-md transition hover:bg-[#c77d99]"
            >
              Open Camera Booth ♡
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <CreationCard
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onOpen={(id) => void handleOpen(id)}
                onRename={(id, name) => void handleRename(id, name)}
                onDuplicate={(id) => void handleDuplicate(id)}
                onDelete={(id) => void handleDelete(id)}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
