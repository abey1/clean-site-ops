import siteHeaderIllustration from "./site-header-illustration-transparent.webp";

/**
 * Shared decorative illustrations. Future entity artwork belongs in this
 * directory and is selected by category rather than embedded in a page.
 */
export const ENTITY_ILLUSTRATIONS = {
  sites: siteHeaderIllustration,
} as const;

export type EntityIllustration = keyof typeof ENTITY_ILLUSTRATIONS;
