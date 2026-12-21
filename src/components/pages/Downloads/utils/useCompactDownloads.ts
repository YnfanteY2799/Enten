import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";

/**
 * A window too narrow or too short for the river: the page keeps one line of speed, and the speed controls move to the top of the
 * settings sheet (F82, download-controls §2).
 *
 * Why the height too: the app opens at 800 × 600, where the river alone would take most of the page.
 */
export const COMPACT_QUERY = "(max-width: 767px), (max-height: 639px)";

/**
 * Whether the Downloads page shows its compact bar instead of the hero.
 *
 * @example
 * ```tsx
 * const compact = useCompactDownloads();
 * return compact ? <DownloadsBar … /> : <DownloadsHero … />;
 * ```
 */
export default function useCompactDownloads(): boolean {
	return useMediaQuery(COMPACT_QUERY);
}
