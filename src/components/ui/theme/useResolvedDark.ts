import { MEDIA_QUERIES } from "@/components/ui/animated/overlay/shared/media-queries.ts";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";

import type { Theme } from "@/types/index.ts";

/**
 * Whether the base theme (Light / Dark / System) draws dark, following the system while it is System.
 *
 * @example
 * ```tsx
 * const dark = useResolvedDark(theme);
 * ```
 */
export default function useResolvedDark(theme: Theme): boolean {
	// Hooks
	const systemDark = useMediaQuery(MEDIA_QUERIES.PREFERS_DARK);

	return theme === "dark" || (theme === "system" && systemDark);
}
