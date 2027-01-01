import siteBannerBuilding from "./site-banner-building.webp";

/**
 * Shared decorative illustrations. Future entity artwork belongs in this
 * directory and is selected by category rather than embedded in a page.
 */
export const ENTITY_ILLUSTRATIONS = {
  sites: siteBannerBuilding,
} as const;

export type EntityIllustration = keyof typeof ENTITY_ILLUSTRATIONS;
