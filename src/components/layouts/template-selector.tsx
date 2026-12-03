"use client";

import { LAYOUT_TEMPLATES } from "@/lib/layout-engine";
import type { TemplateId } from "@/types/layout";

export interface TemplateSelectorProps {
  activeTemplateId: TemplateId | null;
  onSelectTemplate: (templateId: TemplateId) => void;
}

export function TemplateSelector({
  activeTemplateId,
  onSelectTemplate,
}: TemplateSelectorProps) {
  return (
    <section
      aria-label="Template collection"
      className="pretty-studio-card rounded-3xl p-5"
    >
      <div className="mb-3.5 flex items-center justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-[#29252d]">
            Templates ({LAYOUT_TEMPLATES.length})
          </h2>
          <p className="text-xs text-[#29252d]/70">
            One-click curated PRETTY presets &amp; collages
          </p>
        </div>
        <span
          className="rounded-full border border-[#29252d]/20 bg-[#fff09a] px-2 py-0.5 text-xs font-bold text-[#29252d]"
          aria-hidden="true"
        >
          ✦
        </span>
      </div>

      <div className="grid max-h-[28rem] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
        {LAYOUT_TEMPLATES.map((template) => {
          const selected = activeTemplateId === template.id;
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectTemplate(template.id)}
              className={`group flex flex-col justify-between rounded-2xl border p-3 text-left transition ${
                selected
                  ? "border-[#29252d] bg-[#fff09a]/45 shadow-[2px_2px_0_#29252d]"
                  : "border-[#29252d]/15 bg-white hover:-translate-y-0.5 hover:border-[#29252d]/45 hover:bg-[#fff2e8]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: template.previewSwatch,
                    borderColor: template.settings.borderEnabled
                      ? template.settings.borderColor
                      : "#ead3dc",
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs shadow-2xs"
                >
                  {template.accentSymbol}
                </span>

                <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-medium capitalize text-[#9b7483]">
                  {template.settings.orientation === "horizontal"
                    ? "horiz"
                    : "vert"}
                </span>
              </div>

              <div className="mt-2.5">
                <p className="text-xs font-semibold text-[#654c55]">
                  {template.name}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#987b85]">
                  {template.tagline}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
