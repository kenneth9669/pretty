import Link from "next/link";
import { HomeDraftActions } from "@/components/home/home-draft-actions";
import { QuickCreateLauncher } from "@/components/home/quick-create-launcher";
import {
  StudioBrandMark,
  StudioStickerTag,
} from "@/components/ui/studio-doodles";

export default function Home() {
  return (
    <main className="pretty-paper-bg relative min-h-screen overflow-x-hidden text-[#29252d]">
      {/* Subtle pastel studio accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#f6b8cc] opacity-35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#b9d8ff] opacity-40 blur-3xl"
      />

      {/* Top Navigation */}
      <nav
        aria-label="Primary navigation"
        className="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 md:px-10"
      >
        <div className="flex items-center gap-3">
          <StudioBrandMark />
          <span className="hidden rounded-full border border-[#29252d]/20 bg-white/80 px-3 py-1 text-[11px] font-semibold tracking-[0.18em] text-[#29252d]/75 sm:inline-block">
            CREATIVE PHOTO STUDIO
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/camera?tab=templates"
            className="rounded-full border border-[#29252d]/25 bg-white/90 px-4 py-2 text-xs font-semibold text-[#29252d] shadow-[2px_2px_0_rgba(41,37,45,0.12)] transition hover:-translate-y-0.5 hover:bg-[#c9e8c5]"
          >
            Templates
          </Link>
          <Link
            href="/creations"
            className="rounded-full border border-[#29252d]/25 bg-white/90 px-4 py-2 text-xs font-semibold text-[#29252d] shadow-[2px_2px_0_rgba(41,37,45,0.12)] transition hover:-translate-y-0.5 hover:bg-[#fff09a]"
          >
            Saved Creations
          </Link>
        </div>
      </nav>

      {/* Hero Creative Scrapbook Studio */}
      <section className="relative z-10 mx-auto flex max-w-6xl flex-col items-center justify-between gap-12 px-6 pb-14 pt-6 md:flex-row md:px-10 md:py-10">
        <div className="flex-1 text-center md:text-left">
          <div className="mb-4 flex flex-wrap items-center justify-center gap-2 md:justify-start">
            <StudioStickerTag bg="#fff09a" rotateClass="-rotate-2">
              ✦ 28 FILTERS · 17 LIVE FX
            </StudioStickerTag>
            <StudioStickerTag bg="#c8b5f5" rotateClass="rotate-1">
              30 THEME PACKS
            </StudioStickerTag>
          </div>

          <h1 className="font-serif text-5xl font-bold leading-[1.06] tracking-tight text-[#29252d] sm:text-6xl lg:text-7xl">
            Snap, collage &amp;
            <br />
            <span className="inline-block -rotate-1 rounded-2xl border-2 border-[#29252d] bg-[#f6b8cc] px-3 py-0.5 italic shadow-[3px_3px_0_#29252d]">
              remix
            </span>{" "}
            your shots.
          </h1>

          <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-[#29252d]/80 md:mx-0 md:text-base">
            Shoot solo or with friends, browse 30 aesthetic theme packs and 19
            templates, apply live camera effects, layer stickers and bold
            typography, and export print-ready PNG or JPEG keepsakes.
          </p>

          {/* Primary Launch Actions */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 md:justify-start">
            <Link
              href="/camera"
              className="pretty-btn-primary inline-flex min-h-12 items-center rounded-full px-8 py-3 text-sm font-bold tracking-wide transition"
            >
              Start Photo Booth ♡
            </Link>
            <Link
              href="/camera?group=1"
              className="inline-flex min-h-12 items-center rounded-full border-[1.5px] border-[#29252d] bg-[#b9d8ff] px-6 py-3 text-sm font-bold tracking-wide text-[#29252d] shadow-[2px_2px_0_#29252d] transition hover:-translate-y-0.5 hover:shadow-[3px_3px_0_#29252d]"
            >
              Group Booth
            </Link>
            <Link
              href="/camera?tab=templates"
              className="inline-flex min-h-12 items-center rounded-full border-[1.5px] border-[#29252d] bg-[#c9e8c5] px-5 py-3 text-xs font-bold text-[#29252d] shadow-[2px_2px_0_#29252d] transition hover:-translate-y-0.5 hover:shadow-[3px_3px_0_#29252d]"
            >
              Explore Templates
            </Link>
          </div>

          <HomeDraftActions />

          <QuickCreateLauncher />

          <p className="mt-4 text-[11px] font-medium tracking-wide text-[#29252d]/65">
            100% client-side · No account required · Saved locally on your device
          </p>
        </div>

        {/* Asymmetric Scrapbook Collage Preview Card */}
        <div className="relative flex flex-1 items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -left-2 top-3 z-20 -rotate-12 rounded-full border-[1.5px] border-[#29252d] bg-[#fff09a] px-3 py-1 text-xs font-bold text-[#29252d] shadow-[2px_2px_0_#29252d]"
          >
            ☺ SAY CHEESE!
          </div>
          <div
            aria-hidden="true"
            className="absolute -bottom-3 right-2 z-20 rotate-6 rounded-full border-[1.5px] border-[#29252d] bg-[#c9e8c5] px-3 py-1 text-xs font-bold text-[#29252d] shadow-[2px_2px_0_#29252d]"
          >
            ★ 19 TEMPLATES
          </div>

          <div className="w-72 rotate-2 rounded-3xl border-2 border-[#29252d] bg-white p-4 pb-6 shadow-[6px_6px_0_#29252d] transition-transform duration-300 hover:rotate-0 sm:w-80">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex aspect-[4/5] flex-col items-center justify-center rounded-2xl border border-[#29252d]/20 bg-[#f6b8cc]/45 p-2 text-center">
                <span className="text-3xl" aria-hidden="true">🎀</span>
                <span className="mt-1 text-[10px] font-bold text-[#29252d]">
                  Coquette
                </span>
              </div>
              <div className="flex aspect-[4/5] flex-col items-center justify-center rounded-2xl border border-[#29252d] bg-[#29252d] p-2 text-center">
                <span className="text-3xl" aria-hidden="true">⚡</span>
                <span className="mt-1 text-[10px] font-bold text-[#fff09a]">
                  Cyber Y2K
                </span>
              </div>
              <div className="flex aspect-[4/5] flex-col items-center justify-center rounded-2xl border border-[#29252d]/20 bg-[#fff09a]/55 p-2 text-center">
                <span className="text-3xl" aria-hidden="true">🎞</span>
                <span className="mt-1 text-[10px] font-bold text-[#29252d]">
                  35mm Film
                </span>
              </div>
              <div className="flex aspect-[4/5] flex-col items-center justify-center rounded-2xl border border-[#29252d]/20 bg-[#b9d8ff]/55 p-2 text-center">
                <span className="text-3xl" aria-hidden="true">✦</span>
                <span className="mt-1 text-[10px] font-bold text-[#29252d]">
                  Editorial
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between px-1">
              <span className="font-serif text-base font-bold italic text-[#29252d]">
                PRETTY
              </span>
              <span className="rounded-full border border-[#29252d]/25 bg-[#c8b5f5]/50 px-2.5 py-0.5 text-[10px] font-bold text-[#29252d]">
                30 Themes
              </span>
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 pb-8 text-center text-xs font-semibold tracking-widest text-[#29252d]/55">
        PRETTY · LOCAL CREATIVE PHOTO STUDIO
      </footer>
    </main>
  );
}
