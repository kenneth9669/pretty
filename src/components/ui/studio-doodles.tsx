export function StudioBrandMark() {
  return (
    <span className="inline-flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-[#29252d]">
      <span>PRETTY</span>
      <span
        aria-hidden="true"
        className="inline-flex h-6 w-6 -rotate-6 items-center justify-center rounded-full border border-[#29252d] bg-[#fff09a] text-xs shadow-[1.5px_1.5px_0_#29252d]"
      >
        ✦
      </span>
    </span>
  );
}

export function StudioStickerTag({
  children,
  bg = "#fff09a",
  rotateClass = "-rotate-2",
}: {
  children: React.ReactNode;
  bg?: string;
  rotateClass?: string;
}) {
  return (
    <span
      style={{ backgroundColor: bg }}
      className={`inline-flex items-center gap-1 rounded-full border border-[#29252d] px-3 py-1 text-[11px] font-bold tracking-wide text-[#29252d] shadow-[2px_2px_0_#29252d] ${rotateClass}`}
    >
      {children}
    </span>
  );
}
