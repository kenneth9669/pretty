import { clearPhotoSlots } from "@/lib/photo-session-store";

/**
 * Clears all captured photos and photo-dependent session/editing state after
 * completing or cancelling the editing/export workflow, while preserving camera
 * preferences and layout settings.
 */
export function clearCompletedCaptureSession(): void {
  clearPhotoSlots();
}
