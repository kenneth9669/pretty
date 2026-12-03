import { useSyncExternalStore } from "react";
import {
  GROUP_CAPTURE_MODES,
  PARTICIPANT_COLORS,
  type GroupCaptureMode,
  type GroupParticipant,
  type GroupSessionState,
} from "@/types/group";
import type { LayoutId } from "@/types/layout";
import type { CapturedPhoto } from "@/types/photo-booth";

export const MAX_GROUP_PARTICIPANTS = 8;
export const MIN_GROUP_PARTICIPANTS = 2;

function createParticipantId(indexHint: number): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `part-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `part-${Date.now()}-${indexHint}-${Math.random().toString(36).slice(2, 6)}`;
}

export function computeInitials(name: string, fallbackIndex: number): string {
  const cleaned = name.trim();
  if (!cleaned) {
    return `P${fallbackIndex + 1}`;
  }
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function makeParticipant(
  index: number,
  name?: string,
  color?: string
): GroupParticipant {
  const resolvedName = name?.trim() || `Person ${index + 1}`;
  return {
    id: createParticipantId(index),
    name: resolvedName,
    color: color ?? PARTICIPANT_COLORS[index % PARTICIPANT_COLORS.length],
    initials: computeInitials(resolvedName, index),
  };
}

function createDefaultGroupState(): GroupSessionState {
  return {
    enabled: false,
    groupName: "",
    groupSubtitle: "",
    captureMode: "group-sequence",
    participants: [makeParticipant(0), makeParticipant(1)],
    activeTurnIndex: 0,
    photoAssignments: {},
    showParticipantLabels: true,
    showGroupHeader: true,
  };
}

let state: GroupSessionState = createDefaultGroupState();

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeGroupStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGroupSessionSnapshot(): GroupSessionState {
  return state;
}

const SERVER_SNAPSHOT: GroupSessionState = createDefaultGroupState();

export function getGroupServerSnapshot(): GroupSessionState {
  return SERVER_SNAPSHOT;
}

export function useGroupStore(): GroupSessionState {
  return useSyncExternalStore(
    subscribeGroupStore,
    getGroupSessionSnapshot,
    getGroupServerSnapshot
  );
}

// ============================================================================
// Setup & Details
// ============================================================================

export function startGroupSession(options?: {
  groupName?: string;
  groupSubtitle?: string;
  participantCount?: number;
  captureMode?: GroupCaptureMode;
}): void {
  const count = Math.max(
    MIN_GROUP_PARTICIPANTS,
    Math.min(
      MAX_GROUP_PARTICIPANTS,
      options?.participantCount ?? Math.max(2, state.participants.length)
    )
  );
  const participants = Array.from({ length: count }, (_, idx) =>
    state.participants[idx] ? { ...state.participants[idx] } : makeParticipant(idx)
  );

  const captureMode =
    options?.captureMode &&
    GROUP_CAPTURE_MODES.includes(options.captureMode)
      ? options.captureMode
      : state.captureMode;

  state = {
    ...state,
    enabled: true,
    groupName: options?.groupName ?? state.groupName,
    groupSubtitle: options?.groupSubtitle ?? state.groupSubtitle,
    captureMode,
    participants,
    activeTurnIndex: 0,
  };
  emitChange();
}

export function exitGroupSession(): void {
  if (!state.enabled) return;
  state = {
    ...state,
    enabled: false,
  };
  emitChange();
}

export function setGroupDetails(
  patch: Partial<
    Pick<
      GroupSessionState,
      | "groupName"
      | "groupSubtitle"
      | "captureMode"
      | "showParticipantLabels"
      | "showGroupHeader"
    >
  >
): void {
  state = {
    ...state,
    ...patch,
  };
  emitChange();
}

// ============================================================================
// Participant Management
// ============================================================================

export function setParticipantCount(count: number): void {
  const target = Math.max(
    MIN_GROUP_PARTICIPANTS,
    Math.min(MAX_GROUP_PARTICIPANTS, Math.round(count))
  );
  if (target === state.participants.length) return;

  let nextParticipants: GroupParticipant[];
  const nextAssignments = { ...state.photoAssignments };

  if (target > state.participants.length) {
    nextParticipants = [...state.participants];
    for (let i = state.participants.length; i < target; i += 1) {
      nextParticipants.push(makeParticipant(i));
    }
  } else {
    const removedIds = new Set(
      state.participants.slice(target).map((p) => p.id)
    );
    nextParticipants = state.participants.slice(0, target);
    // Reassign removed participants' photos to Group (null) — never discard photos
    for (const [photoId, ownerId] of Object.entries(nextAssignments)) {
      if (ownerId && removedIds.has(ownerId)) {
        nextAssignments[photoId] = null;
      }
    }
  }

  state = {
    ...state,
    participants: nextParticipants,
    activeTurnIndex: Math.min(state.activeTurnIndex, nextParticipants.length - 1),
    photoAssignments: nextAssignments,
  };
  emitChange();
}

export function addParticipant(name?: string): GroupParticipant | null {
  if (state.participants.length >= MAX_GROUP_PARTICIPANTS) {
    return null;
  }
  const created = makeParticipant(state.participants.length, name);
  state = {
    ...state,
    participants: [...state.participants, created],
  };
  emitChange();
  return created;
}

export function renameParticipant(participantId: string, name: string): void {
  const idx = state.participants.findIndex((p) => p.id === participantId);
  if (idx === -1) return;

  const nextName = name.trim() || `Person ${idx + 1}`;
  const next = state.participants.map((p, i) =>
    i === idx
      ? {
          ...p,
          name: nextName,
          initials: computeInitials(nextName, i),
        }
      : p
  );
  state = {
    ...state,
    participants: next,
  };
  emitChange();
}

export function removeParticipant(participantId: string): boolean {
  if (state.participants.length <= MIN_GROUP_PARTICIPANTS) {
    return false;
  }
  const nextParticipants = state.participants.filter(
    (p) => p.id !== participantId
  );
  if (nextParticipants.length === state.participants.length) {
    return false;
  }

  const nextAssignments = { ...state.photoAssignments };
  for (const [photoId, ownerId] of Object.entries(nextAssignments)) {
    if (ownerId === participantId) {
      nextAssignments[photoId] = null;
    }
  }

  state = {
    ...state,
    participants: nextParticipants,
    activeTurnIndex: Math.min(state.activeTurnIndex, nextParticipants.length - 1),
    photoAssignments: nextAssignments,
  };
  emitChange();
  return true;
}

export function reorderParticipant(
  participantId: string,
  direction: "up" | "down"
): boolean {
  const idx = state.participants.findIndex((p) => p.id === participantId);
  if (idx === -1) return false;
  const targetIdx =
    direction === "up"
      ? Math.max(0, idx - 1)
      : Math.min(state.participants.length - 1, idx + 1);
  if (targetIdx === idx) return false;

  const next = [...state.participants];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);

  state = {
    ...state,
    participants: next,
  };
  emitChange();
  return true;
}

// ============================================================================
// Photo Assignment & Turn Tracking
// ============================================================================

export function assignPhotoToParticipant(
  photoId: string,
  participantId: string | null
): void {
  if (!photoId) return;
  if (
    participantId !== null &&
    !state.participants.some((p) => p.id === participantId)
  ) {
    return;
  }
  state = {
    ...state,
    photoAssignments: {
      ...state.photoAssignments,
      [photoId]: participantId,
    },
  };
  emitChange();
}

export function setActiveTurnIndex(index: number): void {
  if (state.participants.length === 0) return;
  const clamped = Math.max(0, Math.min(state.participants.length - 1, index));
  state = {
    ...state,
    activeTurnIndex: clamped,
  };
  emitChange();
}

export function getActiveTurnParticipant(): GroupParticipant | null {
  if (!state.enabled || state.captureMode !== "individual-turns") {
    return null;
  }
  return state.participants[state.activeTurnIndex] ?? state.participants[0] ?? null;
}

export function recordCapturedPhotoForGroup(
  photoId: string,
  slotIndex: number,
  previousSlotPhotoId?: string | null
): void {
  if (!state.enabled) {
    return;
  }

  // On individual slot retake, preserve the previous slot owner if one existed
  if (previousSlotPhotoId && previousSlotPhotoId in state.photoAssignments) {
    const prevOwner = state.photoAssignments[previousSlotPhotoId];
    const nextAssignments = { ...state.photoAssignments };
    delete nextAssignments[previousSlotPhotoId];
    nextAssignments[photoId] = prevOwner;
    state = {
      ...state,
      photoAssignments: nextAssignments,
    };
    emitChange();
    return;
  }

  if (state.captureMode === "individual-turns" && state.participants.length > 0) {
    const turnIdx = state.activeTurnIndex % state.participants.length;
    const owner = state.participants[turnIdx];
    const nextTurn = (slotIndex + 1) % state.participants.length;
    state = {
      ...state,
      activeTurnIndex: nextTurn,
      photoAssignments: {
        ...state.photoAssignments,
        [photoId]: owner.id,
      },
    };
    emitChange();
    return;
  }

  // Group sequence & free group capture default to shared Group shot (null)
  state = {
    ...state,
    photoAssignments: {
      ...state.photoAssignments,
      [photoId]: null,
    },
  };
  emitChange();
}

export function getParticipantLabelForPhoto(
  groupState: GroupSessionState,
  photoId: string | null | undefined
): string | null {
  if (!groupState.enabled || !groupState.showParticipantLabels || !photoId) {
    return null;
  }
  const ownerId = groupState.photoAssignments[photoId];
  if (!ownerId) {
    return groupState.groupName.trim() ? groupState.groupName.trim() : "Group";
  }
  const participant = groupState.participants.find((p) => p.id === ownerId);
  return participant ? participant.name : null;
}

export function selectBestGroupLayoutForParticipants(
  participantCount: number,
  photoCount: number
): LayoutId {
  const effective = Math.max(photoCount, participantCount);
  if (effective <= 1) return "single";
  if (effective === 2) return "two-photo";
  if (effective === 3) return "three-strip";
  if (effective === 4) return "four-grid";
  return "six-collage";
}

export function groupPhotosByParticipant(
  photos: readonly CapturedPhoto[],
  groupState: GroupSessionState = state
): {
  byParticipant: { participant: GroupParticipant; photos: CapturedPhoto[] }[];
  groupPhotos: CapturedPhoto[];
} {
  const byId = new Map<string, CapturedPhoto[]>();
  for (const p of groupState.participants) {
    byId.set(p.id, []);
  }
  const groupPhotos: CapturedPhoto[] = [];

  for (const photo of photos) {
    const ownerId = groupState.photoAssignments[photo.id];
    if (ownerId && byId.has(ownerId)) {
      byId.get(ownerId)!.push(photo);
    } else {
      groupPhotos.push(photo);
    }
  }

  return {
    byParticipant: groupState.participants.map((participant) => ({
      participant,
      photos: byId.get(participant.id) ?? [],
    })),
    groupPhotos,
  };
}

// ============================================================================
// Persistence & Testing
// ============================================================================

export function restoreGroupFromPersistence(
  saved?: GroupSessionState | null
): void {
  if (!saved) {
    state = createDefaultGroupState();
    emitChange();
    return;
  }
  state = {
    ...saved,
    participants: saved.participants.map((p) => ({ ...p })),
    photoAssignments: { ...saved.photoAssignments },
  };
  emitChange();
}

export function clearGroupPhotoAssignments(): void {
  state = {
    ...state,
    activeTurnIndex: 0,
    photoAssignments: {},
  };
  emitChange();
}

export function resetGroupStoreForTesting(): void {
  state = createDefaultGroupState();
  emitChange();
}
