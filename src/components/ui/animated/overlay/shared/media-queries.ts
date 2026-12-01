/**
 * Viewport presets — aligned with stock Tailwind:
 * mobile < `md` (768px), tablet = `md`…<`lg`, desktop = `lg`+ (1024px).
 */
export const MEDIA_QUERIES = {
	/** Phones — below Tailwind `md` (max-width: 767px). */
	MOBILE: "(max-width: 767px)",
	/** Tablets portrait/landscape (768px – 1023px). Matches Tailwind `md` up to below `lg`. */
	TABLET: "(min-width: 768px) and (max-width: 1023px)",
	/** Drawer shell: mobile + tablet (max-width: 1023px). Matches Tailwind `lg` − 1px. */
	DRAWER: "(max-width: 1023px)",
	/** Desktop (min-width: 1024px). Matches Tailwind `lg`+. */
	DESKTOP: "(min-width: 1024px)",
	/** Large desktop (min-width: 1280px). Matches Tailwind `xl`+. */
	LARGE: "(min-width: 1280px)",
	/** `prefers-color-scheme: dark`. */
	PREFERS_DARK: "(prefers-color-scheme: dark)",
	/** `prefers-color-scheme: light`. */
	PREFERS_LIGHT: "(prefers-color-scheme: light)",
	/** `prefers-reduced-motion: reduce` — consider short-circuiting animations when true. */
	PREFERS_REDUCED_MOTION: "(prefers-reduced-motion: reduce)",
} as const;

export type MediaQueryKey = keyof typeof MEDIA_QUERIES;

export { getMediaQuerySnapshot, subscribeToMediaQuery } from "@/utils/hooks/useMediaQuery.ts";

/**
 * Server snapshot for drawer layout — mobile-first so SSR matches phones/tablets
 * and avoids hydration mismatches in TanStack Start.
 */
export function getDrawerLayoutServerSnapshot(): boolean {
	return true;
}
