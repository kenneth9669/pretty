"use client";

import { useState } from "react";
import {
  MAX_GROUP_PARTICIPANTS,
  MIN_GROUP_PARTICIPANTS,
  addParticipant,
  assignPhotoToParticipant,
  exitGroupSession,
  groupPhotosByParticipant,
  removeParticipant,
  renameParticipant,
  reorderParticipant,
  setActiveTurnIndex,
  setGroupDetails,
  setParticipantCount,
  startGroupSession,
} from "@/lib/group-store";
import {
  GROUP_CAPTURE_MODES,
  type GroupCaptureMode,
  type GroupSessionState,
} from "@/types/group";
import type { CapturedPhoto } from "@/types/photo-booth";

export interface GroupBoothPanelProps {
  groupState: GroupSessionState;
  availablePhotos: readonly CapturedPhoto[];
  context: "camera" | "editor";
  onSelectPhotoForEdit?: (photoId: string) => void;
}

const CAPTURE_MODE_LABELS: Record<
  GroupCaptureMode,
  { title: string; desc: string }
> = {
  "group-sequence": {
    title: "Group Sequence",
    desc: "Capture a multi-shot series for everyone together",
  },
  "individual-turns": {
    title: "Individual Turns",
    desc: "Take turns capturing solo shots per participant",
  },
  "free-group": {
    title: "Free Group Capture",
    desc: "Shoot freely and assign photos afterward",
  },
};

export function GroupBoothPanel({
  groupState,
  availablePhotos,
  context,
  onSelectPhotoForEdit,
}: GroupBoothPanelProps) {
  const [filterParticipantId, setFilterParticipantId] = useState<string>("all");

  if (!groupState.enabled) {
    return (
      <section
        aria-label="Group Photo Booth setup"
        className="space-y-4 rounded-3xl border border-[#f2d6e0] bg-white/90 p-5 shadow-xl shadow-[#e6c5d2]/25 backdrop-blur-sm"
      >
        <div>
          <h2 className="font-serif text-xl text-[#654c55]">
            Group Photo Booth
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#947681]">
            Start a shared photo session for friends, couples, or parties.
            Capture together or take individual turns, then label and customize
            every shot.
          </p>
        </div>

        <button
          type="button"
          onClick={() => startGroupSession()}
          className="w-full rounded-full bg-[#d994ad] px-5 py-3 text-xs font-semibold text-white shadow-md shadow-[#e6c5d2]/40 transition hover:bg-[#c77d99]"
        >
          Enable Group Photo Booth
        </button>
      </section>
    );
  }

  const grouped = groupPhotosByParticipant(availablePhotos, groupState);

  const visiblePhotos =
    filterParticipantId === "all"
      ? availablePhotos
      : filterParticipantId === "group"
        ? grouped.groupPhotos
        : (grouped.byParticipant.find(
            (g) => g.participant.id === filterParticipantId
          )?.photos ?? []);

  return (
    <section
      aria-label="Group Photo Booth controls"
      className="space-y-4 rounded-3xl border border-[#f2d6e0] bg-white/90 p-5 shadow-xl shadow-[#e6c5d2]/25 backdrop-blur-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl text-[#654c55]">
            Group Photo Booth
          </h2>
          <p className="text-xs text-[#9c7b87]">
            {groupState.participants.length} participants ·{" "}
            {availablePhotos.length} captured photos
          </p>
        </div>

        <button
          type="button"
          onClick={() => exitGroupSession()}
          className="rounded-full border border-[#edd0dc] bg-[#fff8fa] px-3 py-1 text-[11px] font-medium text-[#755762] hover:bg-[#fcecf2]"
        >
          Switch to Solo
        </button>
      </div>

      {/* Group Title & Subtitle */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-[#755762]">
            Group Name (optional)
          </span>
          <input
            type="text"
            value={groupState.groupName}
            onChange={(e) => setGroupDetails({ groupName: e.target.value })}
            placeholder="e.g. Friends Night"
            className="w-full rounded-full border border-[#edd5df] bg-[#fffafb] px-3.5 py-1.5 text-xs text-[#5d434d] focus:border-[#d58ba5] focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-[#755762]">
            Memory Caption / Date (optional)
          </span>
          <input
            type="text"
            value={groupState.groupSubtitle}
            onChange={(e) => setGroupDetails({ groupSubtitle: e.target.value })}
            placeholder="e.g. Dec 2026"
            className="w-full rounded-full border border-[#edd5df] bg-[#fffafb] px-3.5 py-1.5 text-xs text-[#5d434d] focus:border-[#d58ba5] focus:outline-none"
          />
        </label>
      </div>

      {/* Group Capture Mode (shown prominently in camera, also adjustable) */}
      {context === "camera" ? (
        <div className="space-y-2">
          <span className="block text-xs font-medium uppercase tracking-[0.16em] text-[#a78290]">
            Group Capture Mode
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {GROUP_CAPTURE_MODES.map((mode) => {
              const active = groupState.captureMode === mode;
              const info = CAPTURE_MODE_LABELS[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGroupDetails({ captureMode: mode })}
                  className={`rounded-2xl border p-2.5 text-left transition ${
                    active
                      ? "border-[#d994ad] bg-[#fef1f6] ring-1 ring-[#f3cddc]"
                      : "border-[#f0d6e0] bg-[#fffafb] hover:border-[#e2b5c7]"
                  }`}
                >
                  <span className="block text-xs font-semibold text-[#5c434c]">
                    {info.title}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-[#8d6e79]">
                    {info.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Participant List & Count */}
      <div className="space-y-2.5 rounded-2xl border border-[#f3dce5] bg-[#fff9fb] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-[0.16em] text-[#a78290]">
            Participants ({groupState.participants.length}/
            {MAX_GROUP_PARTICIPANTS})
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={groupState.participants.length <= MIN_GROUP_PARTICIPANTS}
              onClick={() =>
                setParticipantCount(groupState.participants.length - 1)
              }
              aria-label="Decrease participant count"
              className="h-6 w-6 rounded-full border border-[#ebd0db] bg-white text-xs font-bold text-[#755762] disabled:opacity-40"
            >
              -
            </button>
            <button
              type="button"
              disabled={groupState.participants.length >= MAX_GROUP_PARTICIPANTS}
              onClick={() => addParticipant()}
              aria-label="Add participant"
              className="rounded-full border border-[#ebd0db] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#755762] hover:bg-[#fcecf2] disabled:opacity-40"
            >
              + Add
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {groupState.participants.map((p, idx) => {
            const isTurn =
              groupState.captureMode === "individual-turns" &&
              groupState.activeTurnIndex === idx;
            const photoCount =
              grouped.byParticipant.find((g) => g.participant.id === p.id)
                ?.photos.length ?? 0;

            return (
              <div
                key={p.id}
                className={`flex items-center gap-2 rounded-2xl border px-2.5 py-1.5 ${
                  isTurn
                    ? "border-[#d58ba5] bg-[#fff0f6]"
                    : "border-[#f0dce4] bg-white"
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: p.color }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                >
                  {p.initials}
                </span>

                <input
                  type="text"
                  value={p.name}
                  onChange={(e) => renameParticipant(p.id, e.target.value)}
                  aria-label={`Participant ${idx + 1} name`}
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[#5c434c] focus:outline-none"
                />

                <span className="text-[10px] text-[#9c7b87]">
                  {photoCount} {photoCount === 1 ? "shot" : "shots"}
                </span>

                {context === "camera" &&
                groupState.captureMode === "individual-turns" ? (
                  <button
                    type="button"
                    onClick={() => setActiveTurnIndex(idx)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isTurn
                        ? "bg-[#d58ba5] text-white"
                        : "bg-[#f8eaf0] text-[#7c5d69]"
                    }`}
                  >
                    {isTurn ? "Next" : "Turn"}
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => reorderParticipant(p.id, "up")}
                  aria-label={`Move ${p.name} up`}
                  className="rounded-full px-1.5 py-0.5 text-[10px] text-[#7c5d69] hover:bg-[#fcecf2] disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={idx === groupState.participants.length - 1}
                  onClick={() => reorderParticipant(p.id, "down")}
                  aria-label={`Move ${p.name} down`}
                  className="rounded-full px-1.5 py-0.5 text-[10px] text-[#7c5d69] hover:bg-[#fcecf2] disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={
                    groupState.participants.length <= MIN_GROUP_PARTICIPANTS
                  }
                  onClick={() => removeParticipant(p.id)}
                  aria-label={`Remove ${p.name}`}
                  className="rounded-full px-1.5 py-0.5 text-[10px] text-[#a34d65] hover:bg-[#fff0f4] disabled:opacity-30"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Overlay Label & Header Toggles */}
      <div className="flex flex-wrap gap-3 text-xs text-[#6e515c]">
        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={groupState.showParticipantLabels}
            onChange={(e) =>
              setGroupDetails({ showParticipantLabels: e.target.checked })
            }
            className="accent-[#d58ba5]"
          />
          Show name pills on photos
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={groupState.showGroupHeader}
            onChange={(e) =>
              setGroupDetails({ showGroupHeader: e.target.checked })
            }
            className="accent-[#d58ba5]"
          />
          Show group title header
        </label>
      </div>

      {/* Photo-to-Participant Organizer (when photos exist) */}
      {availablePhotos.length > 0 ? (
        <div className="space-y-2.5 rounded-2xl border border-[#f3dce5] bg-[#fff9fb] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-[0.16em] text-[#a78290]">
              Photo Assignments
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFilterParticipantId("all")}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                filterParticipantId === "all"
                  ? "bg-[#d58ba5] text-white"
                  : "border border-[#eed8e1] bg-white text-[#755762]"
              }`}
            >
              All ({availablePhotos.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterParticipantId("group")}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                filterParticipantId === "group"
                  ? "bg-[#d58ba5] text-white"
                  : "border border-[#eed8e1] bg-white text-[#755762]"
              }`}
            >
              Group ({grouped.groupPhotos.length})
            </button>
            {grouped.byParticipant.map(({ participant, photos }) => (
              <button
                key={participant.id}
                type="button"
                onClick={() => setFilterParticipantId(participant.id)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                  filterParticipantId === participant.id
                    ? "bg-[#d58ba5] text-white"
                    : "border border-[#eed8e1] bg-white text-[#755762]"
                }`}
              >
                {participant.name} ({photos.length})
              </button>
            ))}
          </div>

          <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {visiblePhotos.map((photo, idx) => {
              const assignedId = groupState.photoAssignments[photo.id] ?? "";
              return (
                <div
                  key={photo.id}
                  className="flex items-center gap-2 rounded-2xl border border-[#f0dce4] bg-white p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.objectUrl}
                    alt={`Shot ${idx + 1}`}
                    className="h-11 w-11 shrink-0 rounded-xl object-cover"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <select
                      value={assignedId}
                      aria-label={`Assign shot ${idx + 1} to participant`}
                      onChange={(e) =>
                        assignPhotoToParticipant(
                          photo.id,
                          e.target.value ? e.target.value : null
                        )
                      }
                      className="w-full rounded-full border border-[#edd5df] bg-[#fffafb] px-2.5 py-1 text-[11px] font-medium text-[#5c434d] focus:outline-none"
                    >
                      <option value="">Group Shot</option>
                      {groupState.participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    {onSelectPhotoForEdit ? (
                      <button
                        type="button"
                        onClick={() => onSelectPhotoForEdit(photo.id)}
                        className="text-[10px] font-semibold text-[#b86785] hover:underline"
                      >
                        Edit this photo →
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
