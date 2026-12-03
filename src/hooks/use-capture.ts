"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getCameraEffectsSnapshot } from "@/lib/camera-effects-store";
import { captureFrameFromVideo } from "@/lib/capture-frame";
import { recordCapturedPhotoForGroup } from "@/lib/group-store";
import { getLayoutDefinition } from "@/lib/layout-engine";
import { getLayoutSessionSnapshot } from "@/lib/layout-session-store";
import { applyInitialPhotoFilterAndEffect } from "@/lib/photo-edit-store";
import {
  clearPhotoSlots,
  getPhotoSessionSnapshot,
  matchCaptureCountToLayout,
  setPhotoSlot,
  syncCaptureCountWithLayout,
  updateSessionSettings,
  usePhotoSessionStore,
} from "@/lib/photo-session-store";
import type {
  CaptureMode,
  CaptureSettings,
  CapturedPhoto,
  CountdownSeconds,
  IntervalSeconds,
  PausedTimerSnapshot,
  PhotoCount,
  SessionPhase,
} from "@/types/photo-booth";

export interface UseCaptureOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isCameraReady: boolean;
  isMirrored: boolean;
}

export interface UseCaptureResult {
  settings: CaptureSettings;
  slots: (CapturedPhoto | null)[];
  isPhotoCountCustomized: boolean;
  capturedCount: number;
  phase: SessionPhase;
  remainingSeconds: number;
  targetSlotIndex: number;
  retakeSlotIndex: number | null;
  isFlashing: boolean;
  captureError: string | null;
  setPhotoCount: (count: PhotoCount) => void;
  alignPhotoCountWithLayout: (layoutSlotCount: PhotoCount) => void;
  setCountdownSeconds: (seconds: CountdownSeconds) => void;
  setIntervalSeconds: (seconds: IntervalSeconds) => void;
  setCaptureMode: (mode: CaptureMode) => void;
  startSession: () => void;
  pauseSession: () => void;
  resumeSession: () => void;
  cancelSession: () => void;
  restartSession: () => void;
  resetSession: () => void;
  captureManualPhoto: () => Promise<void>;
  retakePhoto: (slotIndex: number) => void;
  pauseForCameraSwitch: () => void;
}

export function useCapture({
  videoRef,
  isCameraReady,
  isMirrored,
}: UseCaptureOptions): UseCaptureResult {
  const { settings, slots, isPhotoCountCustomized } = usePhotoSessionStore();

  const [phase, setPhaseState] = useState<SessionPhase>(() => {
    const initial = getPhotoSessionSnapshot();
    if (initial.slots.length > 0 && initial.slots.every(Boolean)) {
      return "completed";
    }
    if (initial.slots.some(Boolean)) {
      return initial.settings.mode === "manual" ? "manual_active" : "paused";
    }
    return "idle";
  });
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const initial = getPhotoSessionSnapshot();
    const hasPartial =
      initial.slots.some(Boolean) && !initial.slots.every(Boolean);
    return hasPartial && initial.settings.mode === "automatic"
      ? initial.settings.countdownSeconds
      : 0;
  });
  const [targetSlotIndex, setTargetSlotIndex] = useState<number>(() => {
    const initial = getPhotoSessionSnapshot();
    const firstEmpty = initial.slots.findIndex((item) => item === null);
    return firstEmpty === -1 ? 0 : firstEmpty;
  });
  const [retakeSlotIndex, setRetakeSlotIndex] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState<boolean>(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  const phaseRef = useRef<SessionPhase>(phase);
  const remainingRef = useRef<number>(remainingSeconds);
  const targetSlotRef = useRef<number>(targetSlotIndex);
  const retakeSlotRef = useRef<number | null>(null);
  const pausedSnapshotRef = useRef<PausedTimerSnapshot | null>(
    (() => {
      const initial = getPhotoSessionSnapshot();
      const firstEmpty = initial.slots.findIndex((item) => item === null);
      if (
        firstEmpty !== -1 &&
        initial.slots.some(Boolean) &&
        initial.settings.mode === "automatic"
      ) {
        return {
          phase: "countdown",
          remainingSeconds: initial.settings.countdownSeconds,
          targetSlotIndex: firstEmpty,
        };
      }
      return null;
    })()
  );
  const isMirroredRef = useRef<boolean>(isMirrored);
  const isCameraReadyRef = useRef<boolean>(isCameraReady);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepTokenRef = useRef<number>(0);
  const isCapturingRef = useRef<boolean>(false);

  useEffect(() => {
    isMirroredRef.current = isMirrored;
  }, [isMirrored]);

  useEffect(() => {
    isCameraReadyRef.current = isCameraReady;
  }, [isCameraReady]);

  const updatePhase = useCallback((next: SessionPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const updateRemaining = useCallback((seconds: number) => {
    remainingRef.current = seconds;
    setRemainingSeconds(seconds);
  }, []);

  const updateTargetSlot = useCallback((slotIndex: number) => {
    targetSlotRef.current = slotIndex;
    setTargetSlotIndex(slotIndex);
  }, []);

  const updateRetakeSlot = useCallback((slotIndex: number | null) => {
    retakeSlotRef.current = slotIndex;
    setRetakeSlotIndex(slotIndex);
  }, []);

  const clearTimers = useCallback(() => {
    stepTokenRef.current += 1;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const triggerFlash = useCallback(() => {
    if (flashTimerRef.current !== null) {
      clearTimeout(flashTimerRef.current);
    }
    setIsFlashing(true);
    flashTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setIsFlashing(false);
      }
      flashTimerRef.current = null;
    }, 150);
  }, []);

  // Forward declarations via refs so recursive timer functions avoid circular hook deps
  const runCountdownRef = useRef<
    (slotIndex: number, secondsLeft: number, isSingleRetake: boolean) => void
  >(() => {});
  const runIntervalRef = useRef<
    (nextSlotIndex: number, secondsLeft: number) => void
  >(() => {});

  const executeAutoShot = useCallback(
    async (slotIndex: number, isSingleRetake: boolean, token: number) => {
      if (
        !mountedRef.current ||
        token !== stepTokenRef.current ||
        isCapturingRef.current
      ) {
        return;
      }

      const videoEl = videoRef.current;
      if (
        !isCameraReadyRef.current ||
        !videoEl ||
        videoEl.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        videoEl.videoWidth <= 0
      ) {
        // Camera temporarily unavailable (e.g. mid-switch): pause cleanly at 1s instead of skipping a shot
        const snap: PausedTimerSnapshot = {
          phase: "countdown",
          remainingSeconds: 1,
          targetSlotIndex: slotIndex,
        };
        pausedSnapshotRef.current = snap;
        updateRemaining(1);
        updateTargetSlot(slotIndex);
        updatePhase("paused");
        return;
      }

      isCapturingRef.current = true;
      updatePhase("capturing");
      updateRemaining(0);
      setCaptureError(null);
      triggerFlash();

      try {
        const photo = await captureFrameFromVideo(
          videoEl,
          isMirroredRef.current
        );

        // If unmounted or cancelled while frame was encoding, discard cleanly
        if (!mountedRef.current || token !== stepTokenRef.current) {
          URL.revokeObjectURL(photo.objectUrl);
          isCapturingRef.current = false;
          return;
        }

        const previousPhotoId =
          getPhotoSessionSnapshot().slots[slotIndex]?.id ?? null;
        setPhotoSlot(slotIndex, photo);
        recordCapturedPhotoForGroup(
          photo.id,
          slotIndex,
          isSingleRetake ? previousPhotoId : null
        );
        const activeLook = getCameraEffectsSnapshot();
        applyInitialPhotoFilterAndEffect(
          photo.id,
          activeLook.filterPreset,
          activeLook.effectId,
          activeLook.intensity
        );
        isCapturingRef.current = false;

        const latest = getPhotoSessionSnapshot();

        if (isSingleRetake) {
          updateRetakeSlot(null);
          pausedSnapshotRef.current = null;
          const nextEmpty = latest.slots.findIndex((item) => item === null);
          if (nextEmpty === -1) {
            updatePhase("completed");
          } else {
            // Return to paused state pointing at the next remaining slot
            const snap: PausedTimerSnapshot = {
              phase: "countdown",
              remainingSeconds: latest.settings.countdownSeconds,
              targetSlotIndex: nextEmpty,
            };
            pausedSnapshotRef.current = snap;
            updateTargetSlot(nextEmpty);
            updateRemaining(latest.settings.countdownSeconds);
            updatePhase("paused");
          }
          return;
        }

        const nextSlot = latest.slots.findIndex(
          (item, idx) => idx > slotIndex && item === null
        );
        const fallbackEmpty =
          nextSlot !== -1
            ? nextSlot
            : latest.slots.findIndex((item) => item === null);

        if (fallbackEmpty === -1) {
          updateRetakeSlot(null);
          pausedSnapshotRef.current = null;
          updateRemaining(0);
          updatePhase("completed");
        } else {
          runIntervalRef.current(
            fallbackEmpty,
            latest.settings.intervalSeconds
          );
        }
      } catch {
        isCapturingRef.current = false;
        if (!mountedRef.current || token !== stepTokenRef.current) {
          return;
        }
        setCaptureError("Unable to capture photo frame. Please try again.");
        const snap: PausedTimerSnapshot = {
          phase: "countdown",
          remainingSeconds: getPhotoSessionSnapshot().settings.countdownSeconds,
          targetSlotIndex: slotIndex,
        };
        pausedSnapshotRef.current = snap;
        updatePhase("paused");
      }
    },
    [
      triggerFlash,
      updatePhase,
      updateRemaining,
      updateRetakeSlot,
      updateTargetSlot,
      videoRef,
    ]
  );

  const runCountdown = useCallback(
    (slotIndex: number, secondsLeft: number, isSingleRetake: boolean) => {
      clearTimers();
      const token = stepTokenRef.current;

      updateTargetSlot(slotIndex);
      updateRemaining(secondsLeft);
      updatePhase("countdown");

      timerRef.current = setTimeout(() => {
        if (!mountedRef.current || token !== stepTokenRef.current) {
          return;
        }
        timerRef.current = null;

        if (secondsLeft > 1) {
          runCountdownRef.current(slotIndex, secondsLeft - 1, isSingleRetake);
        } else {
          void executeAutoShot(slotIndex, isSingleRetake, token);
        }
      }, 1000);
    },
    [clearTimers, executeAutoShot, updatePhase, updateRemaining, updateTargetSlot]
  );

  const runInterval = useCallback(
    (nextSlotIndex: number, secondsLeft: number) => {
      clearTimers();
      const token = stepTokenRef.current;

      updateTargetSlot(nextSlotIndex);
      updateRemaining(secondsLeft);
      updatePhase("interval");

      timerRef.current = setTimeout(() => {
        if (!mountedRef.current || token !== stepTokenRef.current) {
          return;
        }
        timerRef.current = null;

        if (secondsLeft > 1) {
          runIntervalRef.current(nextSlotIndex, secondsLeft - 1);
        } else {
          const countdown =
            getPhotoSessionSnapshot().settings.countdownSeconds;
          runCountdownRef.current(nextSlotIndex, countdown, false);
        }
      }, 1000);
    },
    [clearTimers, updatePhase, updateRemaining, updateTargetSlot]
  );

  useEffect(() => {
    runCountdownRef.current = runCountdown;
    runIntervalRef.current = runInterval;
  }, [runCountdown, runInterval]);

  const pauseSession = useCallback(() => {
    const currentPhase = phaseRef.current;
    if (currentPhase !== "countdown" && currentPhase !== "interval") {
      return;
    }

    clearTimers();
    const snapshot: PausedTimerSnapshot = {
      phase: currentPhase,
      remainingSeconds: Math.max(1, remainingRef.current),
      targetSlotIndex: targetSlotRef.current,
    };
    pausedSnapshotRef.current = snapshot;
    updatePhase("paused");
  }, [clearTimers, updatePhase]);

  const pauseForCameraSwitch = useCallback(() => {
    if (
      phaseRef.current === "countdown" ||
      phaseRef.current === "interval"
    ) {
      pauseSession();
    }
  }, [pauseSession]);

  const resumeSession = useCallback(() => {
    const snapshot = pausedSnapshotRef.current;
    if (phaseRef.current !== "paused" || !snapshot) {
      return;
    }
    if (!isCameraReadyRef.current) {
      setCaptureError("Wait for the camera preview to finish loading.");
      return;
    }

    setCaptureError(null);
    const isSingleRetake = retakeSlotRef.current !== null;
    const {
      phase: savedPhase,
      remainingSeconds: savedSeconds,
      targetSlotIndex: savedSlot,
    } = snapshot;
    pausedSnapshotRef.current = null;

    if (savedPhase === "countdown") {
      runCountdown(savedSlot, savedSeconds, isSingleRetake);
    } else {
      runInterval(savedSlot, savedSeconds);
    }
  }, [runCountdown, runInterval]);

  const cancelSession = useCallback(() => {
    clearTimers();
    isCapturingRef.current = false;
    setCaptureError(null);
    pausedSnapshotRef.current = null;
    updateRemaining(0);

    // If cancelling an individual photo retake, preserve existing session photos
    if (retakeSlotRef.current !== null) {
      updateRetakeSlot(null);
      const latest = getPhotoSessionSnapshot();
      const firstEmpty = latest.slots.findIndex((item) => item === null);
      if (firstEmpty === -1) {
        updatePhase("completed");
      } else if (latest.settings.mode === "manual") {
        updateTargetSlot(firstEmpty);
        updatePhase("manual_active");
      } else {
        const snap: PausedTimerSnapshot = {
          phase: "countdown",
          remainingSeconds: latest.settings.countdownSeconds,
          targetSlotIndex: firstEmpty,
        };
        pausedSnapshotRef.current = snap;
        updateTargetSlot(firstEmpty);
        updateRemaining(latest.settings.countdownSeconds);
        updatePhase("paused");
      }
      return;
    }

    clearPhotoSlots();
    updateRetakeSlot(null);
    updateTargetSlot(0);
    updatePhase("idle");
  }, [
    clearTimers,
    updatePhase,
    updateRemaining,
    updateRetakeSlot,
    updateTargetSlot,
  ]);

  const startSession = useCallback(() => {
    if (!isCameraReadyRef.current) {
      setCaptureError("Camera is not ready yet.");
      return;
    }

    clearTimers();
    isCapturingRef.current = false;
    setCaptureError(null);
    pausedSnapshotRef.current = null;
    updateRetakeSlot(null);
    clearPhotoSlots();
    updateTargetSlot(0);

    const currentSettings = getPhotoSessionSnapshot().settings;
    if (currentSettings.mode === "automatic") {
      runCountdown(0, currentSettings.countdownSeconds, false);
    } else {
      updateRemaining(0);
      updatePhase("manual_active");
    }
  }, [
    clearTimers,
    runCountdown,
    updatePhase,
    updateRemaining,
    updateRetakeSlot,
    updateTargetSlot,
  ]);

  const restartSession = useCallback(() => {
    startSession();
  }, [startSession]);

  const resetSession = useCallback(() => {
    clearTimers();
    isCapturingRef.current = false;
    setCaptureError(null);
    pausedSnapshotRef.current = null;
    updateRetakeSlot(null);
    updateRemaining(0);
    updateTargetSlot(0);
    clearPhotoSlots();
    const activeLayout = getLayoutDefinition(
      getLayoutSessionSnapshot().customization.layoutId
    );
    syncCaptureCountWithLayout(activeLayout.slotCount as PhotoCount);
    updatePhase("idle");
  }, [
    clearTimers,
    updatePhase,
    updateRemaining,
    updateRetakeSlot,
    updateTargetSlot,
  ]);

  const captureManualPhoto = useCallback(async () => {
    if (isCapturingRef.current) {
      return;
    }

    const videoEl = videoRef.current;
    if (
      !isCameraReadyRef.current ||
      !videoEl ||
      videoEl.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      videoEl.videoWidth <= 0
    ) {
      setCaptureError("Camera is not ready yet.");
      return;
    }

    const latest = getPhotoSessionSnapshot();
    const explicitRetake = retakeSlotRef.current;
    const slotToCapture =
      explicitRetake !== null
        ? explicitRetake
        : latest.slots.findIndex((item) => item === null);

    if (slotToCapture === -1) {
      updatePhase("completed");
      return;
    }

    isCapturingRef.current = true;
    setCaptureError(null);
    updatePhase("capturing");
    triggerFlash();

    try {
      const photo = await captureFrameFromVideo(videoEl, isMirroredRef.current);
      if (!mountedRef.current) {
        URL.revokeObjectURL(photo.objectUrl);
        isCapturingRef.current = false;
        return;
      }

      const previousPhotoId =
        getPhotoSessionSnapshot().slots[slotToCapture]?.id ?? null;
      const isRetake = retakeSlotRef.current !== null;
      setPhotoSlot(slotToCapture, photo);
      recordCapturedPhotoForGroup(
        photo.id,
        slotToCapture,
        isRetake ? previousPhotoId : null
      );
      const activeLook = getCameraEffectsSnapshot();
      applyInitialPhotoFilterAndEffect(
        photo.id,
        activeLook.filterPreset,
        activeLook.effectId,
        activeLook.intensity
      );
      isCapturingRef.current = false;
      updateRetakeSlot(null);

      const afterCapture = getPhotoSessionSnapshot();
      const nextEmpty = afterCapture.slots.findIndex((item) => item === null);
      if (nextEmpty === -1) {
        updateRemaining(0);
        updatePhase("completed");
      } else {
        updateTargetSlot(nextEmpty);
        updatePhase("manual_active");
      }
    } catch {
      isCapturingRef.current = false;
      if (mountedRef.current) {
        setCaptureError("Failed to capture photo. Please try again.");
        updatePhase("manual_active");
      }
    }
  }, [
    triggerFlash,
    updatePhase,
    updateRemaining,
    updateRetakeSlot,
    updateTargetSlot,
    videoRef,
  ]);

  const retakePhoto = useCallback(
    (slotIndex: number) => {
      const latest = getPhotoSessionSnapshot();
      if (
        slotIndex < 0 ||
        slotIndex >= latest.settings.photoCount ||
        isCapturingRef.current
      ) {
        return;
      }
      if (!isCameraReadyRef.current) {
        setCaptureError("Please make sure the camera is active before retaking.");
        return;
      }

      clearTimers();
      setCaptureError(null);
      pausedSnapshotRef.current = null;
      updateRetakeSlot(slotIndex);
      updateTargetSlot(slotIndex);

      if (latest.settings.mode === "automatic") {
        runCountdown(slotIndex, latest.settings.countdownSeconds, true);
      } else {
        updateRemaining(0);
        updatePhase("manual_active");
      }
    },
    [
      clearTimers,
      runCountdown,
      updatePhase,
      updateRemaining,
      updateRetakeSlot,
      updateTargetSlot,
    ]
  );

  const setPhotoCount = useCallback(
    (count: PhotoCount) => {
      if (phaseRef.current !== "idle") {
        return;
      }
      updateSessionSettings(
        { photoCount: count },
        { markPhotoCountCustomized: true }
      );
      updateTargetSlot(0);
    },
    [updateTargetSlot]
  );

  const alignPhotoCountWithLayout = useCallback(
    (layoutSlotCount: PhotoCount) => {
      if (phaseRef.current !== "idle") {
        return;
      }
      if (matchCaptureCountToLayout(layoutSlotCount)) {
        updateTargetSlot(0);
      }
    },
    [updateTargetSlot]
  );

  const setCountdownSeconds = useCallback((seconds: CountdownSeconds) => {
    if (
      phaseRef.current === "countdown" ||
      phaseRef.current === "interval" ||
      phaseRef.current === "capturing"
    ) {
      return;
    }
    updateSessionSettings({ countdownSeconds: seconds });
  }, []);

  const setIntervalSeconds = useCallback((seconds: IntervalSeconds) => {
    if (
      phaseRef.current === "countdown" ||
      phaseRef.current === "interval" ||
      phaseRef.current === "capturing"
    ) {
      return;
    }
    updateSessionSettings({ intervalSeconds: seconds });
  }, []);

  const setCaptureMode = useCallback((mode: CaptureMode) => {
    if (
      phaseRef.current !== "idle" &&
      phaseRef.current !== "completed"
    ) {
      return;
    }
    updateSessionSettings({ mode });
  }, []);

  // Clean up any active timers on unmount without revoking session photos
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stepTokenRef.current += 1;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (flashTimerRef.current !== null) {
        clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, []);

  const capturedCount = slots.reduce(
    (acc, item) => (item !== null ? acc + 1 : acc),
    0
  );

  return {
    settings,
    slots,
    isPhotoCountCustomized,
    capturedCount,
    phase,
    remainingSeconds,
    targetSlotIndex,
    retakeSlotIndex,
    isFlashing,
    captureError,
    setPhotoCount,
    alignPhotoCountWithLayout,
    setCountdownSeconds,
    setIntervalSeconds,
    setCaptureMode,
    startSession,
    pauseSession,
    resumeSession,
    cancelSession,
    restartSession,
    resetSession,
    captureManualPhoto,
    retakePhoto,
    pauseForCameraSwitch,
  };
}
