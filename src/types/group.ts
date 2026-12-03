export const GROUP_CAPTURE_MODES = [
  "group-sequence",
  "individual-turns",
  "free-group",
] as const;

export type GroupCaptureMode = (typeof GROUP_CAPTURE_MODES)[number];

export interface GroupParticipant {
  id: string;
  name: string;
  color: string;
  initials: string;
}

export interface GroupSessionState {
  enabled: boolean;
  groupName: string;
  groupSubtitle: string;
  captureMode: GroupCaptureMode;
  participants: GroupParticipant[];
  activeTurnIndex: number;
  /** Maps photoId -> participantId (or null for shared Group shot) */
  photoAssignments: Record<string, string | null>;
  showParticipantLabels: boolean;
  showGroupHeader: boolean;
}

export const PARTICIPANT_COLORS: readonly string[] = [
  "#e48cab",
  "#7fb4f2",
  "#a78bfa",
  "#f59e0b",
  "#34d399",
  "#fb7185",
  "#38bdf8",
  "#c084fc",
] as const;
