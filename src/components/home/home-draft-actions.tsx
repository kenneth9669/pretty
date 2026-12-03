"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listSavedCreations } from "@/lib/persistence/creations-repository";

export function HomeDraftActions() {
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    let active = true;
    async function checkSavedCreations() {
      try {
        const saved = await listSavedCreations({ includeDraft: false });
        if (!active) return;
        setSavedCount(saved.length);
      } catch {
        // IndexedDB unavailable or empty; degrade silently on homepage
      }
    }
    void checkSavedCreations();
    return () => {
      active = false;
    };
  }, []);

  if (savedCount === 0) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3 md:justify-start">
        <Link
          href="/creations"
          className="text-xs font-medium text-[#9f7585] underline decoration-[#e2bccb] underline-offset-4 transition hover:text-[#654c55]"
        >
          Saved Creations Gallery
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
      <Link
        href="/creations"
        className="rounded-full border border-[#ead0db] bg-white/85 px-5 py-2.5 text-xs font-medium text-[#755762] transition hover:bg-[#fcecf2]"
      >
        Saved Creations ({savedCount})
      </Link>
    </div>
  );
}
