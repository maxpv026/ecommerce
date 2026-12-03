/**
 * Choices the admin product editor offers — client-safe, shared by the
 * editor UI and the server action that validates it (lib/actions/inventory).
 */

/** Catalog categories (lib/catalogFacets CATEGORIES). cylinders / blends are sold by the kg (lib/pricing). */
export const PRODUCT_CATEGORIES = ["cylinders", "blends", "equipment", "recovery"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/** ASHRAE 34 safety class, or n/a for equipment. */
export const SAFETY_CLASSES = ["A1", "A2L", "A3", "n/a"] as const;
