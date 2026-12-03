export {
  BACKGROUND_COLOR_SWATCHES,
  BORDER_COLOR_SWATCHES,
  BORDER_WIDTH_LIMITS,
  CORNER_RADIUS_LIMITS,
  LAYOUT_DEFINITIONS,
  SPACING_LIMITS,
  getLayoutDefinition,
  selectBestInitialLayoutForCount,
} from "@/lib/layout-engine/definitions";

export {
  DEFAULT_LAYOUT_CUSTOMIZATION,
  LAYOUT_TEMPLATES,
  buildCustomizationFromTemplate,
  getTemplateById,
} from "@/lib/layout-engine/templates";

export {
  computeCanvasDimensionsForAspect,
  computeCompositionGeometry,
  computeCoverCrop,
  hitTestFreeformSlots,
  sanitizeCustomCanvasSize,
  sanitizeFreeformSlot,
} from "@/lib/layout-engine/geometry";

export {
  SCRAPBOOK_PAPER_META,
  SLOT_FRAME_META,
} from "@/lib/layout-engine/scrapbook";

export {
  renderCompositionToCanvas,
  type GroupOverlayOptions,
  type RenderCompositionOptions,
  type RenderablePhotoSource,
} from "@/lib/layout-engine/renderer";
