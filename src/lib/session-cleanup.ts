import { clearGroupPhotoAssignments } from "@/lib/group-store";
import { clearWorkingDraftSession } from "@/lib/persistence/draft-store";
import { clearPhotoSlots } from "@/lib/photo-session-store";

/**
 * Clears all captured photos and photo-dependent session/editing state after
 * completing the editing/export workflow, while preserving camera preferences,
 * layout settings, and saved creations in IndexedDB.
 */
export function clearCompletedCaptureSession(): void {
  clearPhotoSlots();
  clearGroupPhotoAssignments();
  clearWorkingDraftSession();
}
