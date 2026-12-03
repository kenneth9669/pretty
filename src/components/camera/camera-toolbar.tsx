"use client";

import type {
  CameraDevice,
  CameraStatus,
  FacingModePreference,
} from "@/types/photo-booth";

export interface CameraToolbarProps {
  status: CameraStatus;
  devices: CameraDevice[];
  activeDeviceId: string | null;
  facingMode: FacingModePreference;
  isMirrored: boolean;
  disabled?: boolean;
  activeLookLabel?: string;
  onOpenEffects?: () => void;
  onSelectDevice: (deviceId: string) => void;
  onSwitchFacingMode: () => void;
  onToggleMirror: () => void;
}

export function CameraToolbar({
  status,
  devices,
  activeDeviceId,
  facingMode,
  isMirrored,
  disabled = false,
  activeLookLabel,
  onOpenEffects,
  onSelectDevice,
  onSwitchFacingMode,
  onToggleMirror,
}: CameraToolbarProps) {
  const isBusy = status === "requesting" || disabled;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#f2d6e0] bg-white/80 px-3.5 py-2.5 shadow-sm shadow-[#e6c5d2]/20 backdrop-blur-sm">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            status === "ready"
              ? "bg-[#d58ba5]"
              : status === "requesting"
                ? "animate-pulse bg-[#e6b8c9]"
                : "bg-[#d4b8c2]"
          }`}
        />

        {devices.length > 1 ? (
          <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-[#7d5e69]">
            <span className="sr-only">Select camera</span>
            <select
              aria-label="Select camera device"
              value={activeDeviceId ?? ""}
              disabled={isBusy}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="min-h-9 w-full max-w-xs truncate rounded-full border border-[#edd0dc] bg-[#fff9fb] px-3.5 py-1.5 text-xs font-medium text-[#654c55] outline-none transition focus:border-[#d994ad] focus:ring-2 focus:ring-[#f3d4e0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {devices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="truncate text-xs font-medium text-[#8c6c77]">
            {devices[0]?.label ??
              (status === "ready" ? "Camera connected" : "Camera")}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onOpenEffects ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onOpenEffects}
            title="Open live camera filters and effects"
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#edd0dc] bg-[#fff8fa] px-3 py-1.5 text-xs font-medium text-[#755460] transition hover:border-[#dfb2c4] hover:bg-[#fcecf2] disabled:opacity-50"
          >
            <span aria-hidden="true">✨</span>
            <span className="max-w-[9rem] truncate">
              {activeLookLabel || "Filters & FX"}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onSwitchFacingMode}
          disabled={isBusy || status === "denied" || status === "unavailable"}
          title="Switch between front and rear camera"
          aria-label={`Switch camera (currently ${
            facingMode === "user" ? "front" : "rear"
          })`}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#edd0dc] bg-[#fff8fa] px-3.5 py-1.5 text-xs font-medium text-[#6e525c] transition hover:border-[#dfb2c4] hover:bg-[#fcecf2] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-3.5 w-3.5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 7h11m0 0-3-3m3 3-3 3M20 17H9m0 0 3-3m-3 3 3 3"
            />
          </svg>
          <span>Switch</span>
        </button>

        <button
          type="button"
          onClick={onToggleMirror}
          disabled={status !== "ready" || disabled}
          title="Flip live camera horizontally"
          aria-pressed={isMirrored}
          aria-label="Toggle mirror preview"
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
            isMirrored
              ? "border-[#dfa6bc] bg-[#fbeaf0] text-[#654c55]"
              : "border-[#edd0dc] bg-[#fff8fa] text-[#8c6c77] hover:bg-[#fcecf2]"
          }`}
        >
          <span>Mirror</span>
        </button>
      </div>
    </div>
  );
}
