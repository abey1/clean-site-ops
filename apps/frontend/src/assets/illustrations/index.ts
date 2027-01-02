import siteBannerBuilding from "./site-banner-building.webp";
import receptionistDashboardBanner from "./receptionist-dashboard-banner.webp";
import ownerDashboardBanner from "./owner-dashboard-banner.webp";
import supervisorDashboardBanner from "./supervisor-dashboard-banner.png";

/**
 * Shared decorative illustrations. Future entity artwork belongs in this
 * directory and is selected by category rather than embedded in a page.
 */
export const ENTITY_ILLUSTRATIONS = {
  sites: siteBannerBuilding,
} as const;

export const DASHBOARD_ILLUSTRATIONS = {
  supervisor: supervisorDashboardBanner,
  receptionist: receptionistDashboardBanner,
  owner: ownerDashboardBanner,
} as const;

export type EntityIllustration = keyof typeof ENTITY_ILLUSTRATIONS;
