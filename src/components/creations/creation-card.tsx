"use client";

import { useState } from "react";
import { getThemePackById } from "@/lib/themes/theme-packs";
import type { CreationListItem } from "@/types/persistence";

export interface CreationCardProps {
  item: CreationListItem;
  busy?: boolean;
  onOpen: (id: string) => void;
  onRename: (id: string, newName: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

function formatDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function CreationCard({
  item,
  busy = false,
  onOpen,
  onRename,
  onDuplicate,
  onDelete,
}: CreationCardProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const theme = item.themeId ? getThemePackById(item.themeId) : undefined;

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== item.name) {
      onRename(item.id, trimmed);
    }
    setIsRenaming(false);
  };

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-3xl border-[1.5px] border-[#29252d]/25 bg-white shadow-[3px_3px_0_rgba(41,37,45,0.12)] transition hover:-translate-y-0.5 hover:border-[#29252d]/60">
      {/* Preview Thumbnail */}
      <button
        type="button"
        disabled={busy}
        onClick={() => onOpen(item.id)}
        aria-label={`Open ${item.name} in editor`}
        className="group relative flex h-52 w-full items-center justify-center overflow-hidden border-b border-[#29252d]/10 bg-[#fff2e8]/65"
      >
        {item.thumbnailDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.thumbnailDataUrl}
            alt={`${item.name} preview`}
            className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-xs text-[#9c7b87]">
            <span className="text-2xl">🖼</span>
            <span>{item.layoutSummary}</span>
          </div>
        )}

        <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-[#654c55] shadow-2xs backdrop-blur-xs">
          {item.photoCount} {item.photoCount === 1 ? "photo" : "photos"}
        </span>
      </button>

      {/* Details & Actions */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5">
          {isRenaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                autoFocus
                aria-label="Creation name"
                className="w-full rounded-full border border-[#d58ba5] bg-[#fffafb] px-3 py-1 text-xs font-semibold text-[#5c434c] focus:outline-none"
              />
            </form>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-1 font-serif text-lg text-[#5c434c]">
                {item.name}
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraftName(item.name);
                  setIsRenaming(true);
                }}
                aria-label={`Rename ${item.name}`}
                className="shrink-0 rounded-full border border-[#edd5df] bg-[#fff8fa] px-2.5 py-0.5 text-[10px] font-medium text-[#7c5d69] hover:bg-[#fceaf1]"
              >
                Rename
              </button>
            </div>
          )}

          <p className="text-[11px] text-[#9b7b87]">
            Updated {formatDate(item.updatedAt)}
          </p>

          <div className="flex flex-wrap gap-1 pt-0.5 text-[10px]">
            <span className="rounded-full border border-[#f0dce4] bg-[#fff9fb] px-2 py-0.5 text-[#755762]">
              {item.layoutSummary}
            </span>
            {theme ? (
              <span className="rounded-full border border-[#f0dce4] bg-[#fff4f8] px-2 py-0.5 text-[#8a4d66]">
                {theme.name}
              </span>
            ) : null}
          </div>
        </div>

        {confirmDelete ? (
          <div className="space-y-2 rounded-2xl border border-[#f2c4d0] bg-[#fff5f7] p-2.5 text-[11px] text-[#7a3f50]">
            <p className="font-medium">
              Delete &ldquo;{item.name}&rdquo; permanently from this device?
            </p>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete(item.id);
                }}
                className="flex-1 rounded-full bg-[#c9506f] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#b23d5b]"
              >
                Delete Permanently
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-full border border-[#e6c3d0] bg-white px-3 py-1.5 text-[11px] font-medium text-[#6e515c] hover:bg-[#fff8fa]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpen(item.id)}
              className="flex-1 rounded-full bg-[#d994ad] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#c77d99] disabled:opacity-50"
            >
              Open &amp; Edit
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDuplicate(item.id)}
              aria-label={`Duplicate ${item.name}`}
              className="rounded-full border border-[#e8c6d4] bg-[#fff8fa] px-3 py-2 text-xs font-medium text-[#755460] transition hover:bg-[#fcecf2] disabled:opacity-50"
            >
              Duplicate
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${item.name}`}
              className="rounded-full border border-[#f0cbd6] bg-white px-3 py-2 text-xs font-medium text-[#a34d65] transition hover:bg-[#fff0f4] disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
