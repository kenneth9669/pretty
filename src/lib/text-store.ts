import { useSyncExternalStore } from "react";
import { getTextPresetById } from "@/lib/text/presets";
import { sanitizePlacedTextLayer, sanitizeTextStyle } from "@/lib/text/renderer";
import type {
  PlacedTextLayer,
  TextLayerDirection,
  TextLayerStyle,
  TextPresetId,
  TextTargetScope,
} from "@/types/text";

const MAX_TEXT_UNDO_STEPS = 50;

export interface TextHistoryEntry {
  past: PlacedTextLayer[][];
  present: PlacedTextLayer[];
  future: PlacedTextLayer[][];
  interactionBase: PlacedTextLayer[] | null;
}

export interface TextStoreState {
  scopes: Record<string, TextHistoryEntry>;
  selectedByScope: Record<string, string | null>;
}

type Listener = () => void;

let state: TextStoreState = {
  scopes: {},
  selectedByScope: {},
};

const listeners = new Set<Listener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeTextStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTextStoreSnapshot(): TextStoreState {
  return state;
}

const SERVER_SNAPSHOT: TextStoreState = {
  scopes: {},
  selectedByScope: {},
};

export function getTextStoreServerSnapshot(): TextStoreState {
  return SERVER_SNAPSHOT;
}

export function getTextScopeKey(scope: TextTargetScope): string {
  return scope.kind === "composition" ? "composition" : `photo:${scope.photoId}`;
}

function createTextLayerId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `txt-${crypto.randomUUID()}`;
  }
  return `txt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneTextLayer(layer: PlacedTextLayer): PlacedTextLayer {
  return {
    ...layer,
    style: { ...layer.style },
  };
}

function cloneTextLayerList(
  list: readonly PlacedTextLayer[]
): PlacedTextLayer[] {
  return list.map(cloneTextLayer);
}

function areTextLayerListsEqual(
  a: readonly PlacedTextLayer[],
  b: readonly PlacedTextLayer[]
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const la = a[i];
    const lb = b[i];
    if (
      la.id !== lb.id ||
      la.text !== lb.text ||
      la.presetId !== lb.presetId ||
      Math.abs(la.x - lb.x) > 0.0002 ||
      Math.abs(la.y - lb.y) > 0.0002 ||
      Math.abs(la.scale - lb.scale) > 0.0005 ||
      Math.abs(la.rotation - lb.rotation) > 0.05 ||
      la.style.fontFamily !== lb.style.fontFamily ||
      la.style.fontWeight !== lb.style.fontWeight ||
      la.style.italic !== lb.style.italic ||
      la.style.uppercase !== lb.style.uppercase ||
      la.style.fontSize !== lb.style.fontSize ||
      la.style.color !== lb.style.color ||
      la.style.align !== lb.style.align ||
      la.style.letterSpacing !== lb.style.letterSpacing ||
      la.style.lineHeight !== lb.style.lineHeight ||
      la.style.opacity !== lb.style.opacity ||
      la.style.strokeEnabled !== lb.style.strokeEnabled ||
      la.style.strokeColor !== lb.style.strokeColor ||
      la.style.strokeWidth !== lb.style.strokeWidth ||
      la.style.shadowEnabled !== lb.style.shadowEnabled ||
      la.style.shadowColor !== lb.style.shadowColor ||
      la.style.shadowBlur !== lb.style.shadowBlur ||
      la.style.backgroundEnabled !== lb.style.backgroundEnabled ||
      la.style.backgroundColor !== lb.style.backgroundColor ||
      la.style.backgroundPadding !== lb.style.backgroundPadding ||
      la.style.backgroundRadius !== lb.style.backgroundRadius ||
      la.style.curveMode !== lb.style.curveMode ||
      la.style.curveAmount !== lb.style.curveAmount
    ) {
      return false;
    }
  }
  return true;
}

function getOrCreateScopeEntry(scopeKey: string): TextHistoryEntry {
  return (
    state.scopes[scopeKey] ?? {
      past: [],
      present: [],
      future: [],
      interactionBase: null,
    }
  );
}

function pushPast(
  past: readonly PlacedTextLayer[][],
  snapshot: readonly PlacedTextLayer[]
): PlacedTextLayer[][] {
  const next = [...past, cloneTextLayerList(snapshot)];
  if (next.length > MAX_TEXT_UNDO_STEPS) {
    return next.slice(next.length - MAX_TEXT_UNDO_STEPS);
  }
  return next;
}

function settleInteractionIfNeeded(entry: TextHistoryEntry): TextHistoryEntry {
  if (!entry.interactionBase) {
    return entry;
  }
  if (areTextLayerListsEqual(entry.interactionBase, entry.present)) {
    return {
      ...entry,
      interactionBase: null,
    };
  }
  return {
    past: pushPast(entry.past, entry.interactionBase),
    present: entry.present,
    future: [],
    interactionBase: null,
  };
}

const EMPTY_LAYERS: readonly PlacedTextLayer[] = [];

export function getTextLayersForScope(
  scope: TextTargetScope
): readonly PlacedTextLayer[] {
  return state.scopes[getTextScopeKey(scope)]?.present ?? EMPTY_LAYERS;
}

export function getSelectedTextLayerIdForScope(
  scope: TextTargetScope
): string | null {
  return state.selectedByScope[getTextScopeKey(scope)] ?? null;
}

export function selectTextLayer(
  scope: TextTargetScope,
  layerId: string | null
): void {
  const key = getTextScopeKey(scope);
  if ((state.selectedByScope[key] ?? null) === layerId) {
    return;
  }
  state = {
    ...state,
    selectedByScope: {
      ...state.selectedByScope,
      [key]: layerId,
    },
  };
  emitChange();
}

export function canUndoTextLayers(scope: TextTargetScope): boolean {
  const entry = state.scopes[getTextScopeKey(scope)];
  if (!entry) return false;
  if (
    entry.interactionBase &&
    !areTextLayerListsEqual(entry.interactionBase, entry.present)
  ) {
    return true;
  }
  return entry.past.length > 0;
}

export function canRedoTextLayers(scope: TextTargetScope): boolean {
  const entry = state.scopes[getTextScopeKey(scope)];
  if (!entry) return false;
  return entry.future.length > 0;
}

export function beginTextInteraction(scope: TextTargetScope): void {
  const key = getTextScopeKey(scope);
  const current = getOrCreateScopeEntry(key);
  if (current.interactionBase !== null) {
    return;
  }
  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        ...current,
        interactionBase: cloneTextLayerList(current.present),
      },
    },
  };
  emitChange();
}

export function commitTextInteraction(scope: TextTargetScope): void {
  const key = getTextScopeKey(scope);
  const current = state.scopes[key];
  if (!current || current.interactionBase === null) {
    return;
  }
  const settled = settleInteractionIfNeeded(current);
  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: settled,
    },
  };
  emitChange();
}

export function addTextLayerToScope(
  scope: TextTargetScope,
  presetId: TextPresetId = "coquette-caption",
  customText?: string
): PlacedTextLayer {
  const key = getTextScopeKey(scope);
  const settled = settleInteractionIfNeeded(getOrCreateScopeEntry(key));
  const preset = getTextPresetById(presetId);

  const cascade = (settled.present.length % 5) * 0.04 - 0.08;
  const layer = sanitizePlacedTextLayer({
    id: createTextLayerId(),
    text: customText ?? preset?.defaultText ?? "PRETTY",
    x: 0.5,
    y: clampInitialY(0.5 + cascade),
    scale: 1,
    rotation: 0,
    style: preset ? { ...preset.style } : sanitizeTextStyle({
      fontFamily: "editorial-serif",
      fontWeight: 600,
      italic: false,
      uppercase: false,
      fontSize: 48,
      color: "#654c55",
      align: "center",
      letterSpacing: 0,
      lineHeight: 1.2,
      opacity: 1,
      strokeEnabled: false,
      strokeColor: "#ffffff",
      strokeWidth: 4,
      shadowEnabled: false,
      shadowColor: "rgba(35, 20, 26, 0.35)",
      shadowBlur: 10,
      backgroundEnabled: false,
      backgroundColor: "#ffffff",
      backgroundPadding: 14,
      backgroundRadius: 16,
      curveMode: "none",
      curveAmount: 40,
    }),
    presetId,
  });

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: [...settled.present, layer],
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: layer.id,
    },
  };
  emitChange();
  return layer;
}

function clampInitialY(y: number): number {
  return Math.min(0.88, Math.max(0.12, y));
}

export function updateTextLayer(
  scope: TextTargetScope,
  layerId: string,
  patch: Partial<Pick<PlacedTextLayer, "text" | "x" | "y" | "scale" | "rotation">>,
  options?: { transient?: boolean }
): void {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return;

  const idx = raw.present.findIndex((item) => item.id === layerId);
  if (idx === -1) return;

  const updated = sanitizePlacedTextLayer({
    ...raw.present[idx],
    ...patch,
  });

  const nextPresent = [...raw.present];
  nextPresent[idx] = updated;

  commitOrTransientUpdate(key, raw, nextPresent, options?.transient);
}

export function updateTextLayerStyle(
  scope: TextTargetScope,
  layerId: string,
  stylePatch: Partial<TextLayerStyle>,
  options?: { transient?: boolean }
): void {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return;

  const idx = raw.present.findIndex((item) => item.id === layerId);
  if (idx === -1) return;

  const updated = sanitizePlacedTextLayer({
    ...raw.present[idx],
    presetId: null,
    style: {
      ...raw.present[idx].style,
      ...stylePatch,
    },
  });

  const nextPresent = [...raw.present];
  nextPresent[idx] = updated;

  commitOrTransientUpdate(key, raw, nextPresent, options?.transient);
}

export function applyPresetToTextLayer(
  scope: TextTargetScope,
  layerId: string,
  presetId: TextPresetId
): void {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  const preset = getTextPresetById(presetId);
  if (!raw || !preset) return;

  const idx = raw.present.findIndex((item) => item.id === layerId);
  if (idx === -1) return;

  const updated = sanitizePlacedTextLayer({
    ...raw.present[idx],
    presetId,
    style: { ...preset.style },
  });

  const nextPresent = [...raw.present];
  nextPresent[idx] = updated;

  commitOrTransientUpdate(key, raw, nextPresent, false);
}

function commitOrTransientUpdate(
  key: string,
  raw: TextHistoryEntry,
  nextPresent: PlacedTextLayer[],
  transient?: boolean
): void {
  if (transient || raw.interactionBase !== null) {
    const base = raw.interactionBase ?? cloneTextLayerList(raw.present);
    if (
      areTextLayerListsEqual(raw.present, nextPresent) &&
      raw.interactionBase !== null
    ) {
      return;
    }
    state = {
      ...state,
      scopes: {
        ...state.scopes,
        [key]: {
          ...raw,
          present: nextPresent,
          interactionBase: base,
          future: [],
        },
      },
    };
    emitChange();
    return;
  }

  const settled = settleInteractionIfNeeded(raw);
  if (areTextLayerListsEqual(settled.present, nextPresent)) {
    return;
  }

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
  };
  emitChange();
}

export function duplicateTextLayer(
  scope: TextTargetScope,
  layerId: string
): PlacedTextLayer | null {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return null;

  const settled = settleInteractionIfNeeded(raw);
  const source = settled.present.find((item) => item.id === layerId);
  if (!source) return null;

  const copy = sanitizePlacedTextLayer({
    ...cloneTextLayer(source),
    id: createTextLayerId(),
    x: Math.min(0.92, source.x + 0.04),
    y: Math.min(0.92, source.y + 0.05),
  });

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: [...settled.present, copy],
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: copy.id,
    },
  };
  emitChange();
  return copy;
}

export function deleteTextLayer(
  scope: TextTargetScope,
  layerId: string
): boolean {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return false;

  const settled = settleInteractionIfNeeded(raw);
  if (!settled.present.some((item) => item.id === layerId)) {
    return false;
  }

  const nextPresent = settled.present.filter((item) => item.id !== layerId);
  const nextSelected =
    state.selectedByScope[key] === layerId
      ? null
      : (state.selectedByScope[key] ?? null);

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: nextSelected,
    },
  };
  emitChange();
  return true;
}

export function reorderTextLayer(
  scope: TextTargetScope,
  layerId: string,
  direction: TextLayerDirection
): boolean {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return false;

  const settled = settleInteractionIfNeeded(raw);
  const index = settled.present.findIndex((item) => item.id === layerId);
  if (index === -1) return false;

  const last = settled.present.length - 1;
  let targetIndex = index;
  if (direction === "forward") targetIndex = Math.min(last, index + 1);
  else if (direction === "backward") targetIndex = Math.max(0, index - 1);
  else if (direction === "front") targetIndex = last;
  else if (direction === "back") targetIndex = 0;

  if (targetIndex === index) return false;

  const nextPresent = [...settled.present];
  const [moved] = nextPresent.splice(index, 1);
  nextPresent.splice(targetIndex, 0, moved);

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
  };
  emitChange();
  return true;
}

export function clearTextLayersInScope(scope: TextTargetScope): void {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return;

  const settled = settleInteractionIfNeeded(raw);
  if (settled.present.length === 0) return;

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: [],
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: null,
    },
  };
  emitChange();
}

export function restoreTextLayersInScope(
  scope: TextTargetScope,
  layers: readonly PlacedTextLayer[]
): void {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key] ?? {
    past: [],
    present: [],
    future: [],
    interactionBase: null,
  };
  const settled = settleInteractionIfNeeded(raw);
  const nextPresent = layers.map((l) => sanitizePlacedTextLayer(cloneTextLayer(l)));

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: pushPast(settled.past, settled.present),
        present: nextPresent,
        future: [],
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: null,
    },
  };
  emitChange();
}

export function undoTextLayers(scope: TextTargetScope): boolean {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw) return false;

  const settled = settleInteractionIfNeeded(raw);
  if (settled.past.length === 0) return false;

  const nextPast = settled.past.slice(0, -1);
  const restored = settled.past[settled.past.length - 1];
  const nextFuture = [cloneTextLayerList(settled.present), ...settled.future];

  const currentSel = state.selectedByScope[key] ?? null;
  const keepSel =
    currentSel && restored.some((item) => item.id === currentSel)
      ? currentSel
      : null;

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: nextPast,
        present: cloneTextLayerList(restored),
        future: nextFuture,
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: keepSel,
    },
  };
  emitChange();
  return true;
}

export function redoTextLayers(scope: TextTargetScope): boolean {
  const key = getTextScopeKey(scope);
  const raw = state.scopes[key];
  if (!raw || raw.future.length === 0) return false;

  const [nextState, ...remainingFuture] = raw.future;
  const nextPast = pushPast(raw.past, raw.present);

  const currentSel = state.selectedByScope[key] ?? null;
  const keepSel =
    currentSel && nextState.some((item) => item.id === currentSel)
      ? currentSel
      : null;

  state = {
    ...state,
    scopes: {
      ...state.scopes,
      [key]: {
        past: nextPast,
        present: cloneTextLayerList(nextState),
        future: remainingFuture,
        interactionBase: null,
      },
    },
    selectedByScope: {
      ...state.selectedByScope,
      [key]: keepSel,
    },
  };
  emitChange();
  return true;
}

export function removePhotoTextScope(photoId: string): void {
  const key = `photo:${photoId}`;
  if (!(key in state.scopes) && !(key in state.selectedByScope)) {
    return;
  }
  const nextScopes = { ...state.scopes };
  const nextSelected = { ...state.selectedByScope };
  delete nextScopes[key];
  delete nextSelected[key];
  state = {
    ...state,
    scopes: nextScopes,
    selectedByScope: nextSelected,
  };
  emitChange();
}

export function clearAllPhotoTextScopes(): void {
  const nextScopes: Record<string, TextHistoryEntry> = {};
  const nextSelected: Record<string, string | null> = {};

  if (state.scopes.composition) {
    nextScopes.composition = state.scopes.composition;
  }
  if (state.selectedByScope.composition) {
    nextSelected.composition = state.selectedByScope.composition;
  }

  state = {
    ...state,
    scopes: nextScopes,
    selectedByScope: nextSelected,
  };
  emitChange();
}

export function resetAllTextStateForTesting(): void {
  state = {
    scopes: {},
    selectedByScope: {},
  };
  emitChange();
}

export function useTextStore(): TextStoreState {
  return useSyncExternalStore(
    subscribeTextStore,
    getTextStoreSnapshot,
    getTextStoreServerSnapshot
  );
}
