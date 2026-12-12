import { useAmbientStore, type AmbientLevel } from "@/stores/ambient.ts";
import { useEffect } from "react";

/**
 * Declares this page's ambient backdrop. Restores calm / no-focus on leave.
 *
 * @example
 * ```tsx
 * useAmbientFocus(null, "calm");
 * useAmbientFocus(seriesId, "hero");
 * ```
 */
export default function useAmbientFocus(focus: string | null, level: AmbientLevel): void {
	useEffect(() => {
		useAmbientStore.getState().setFocus(focus, level);
		return (): void => {
			useAmbientStore.getState().setFocus(null, "calm");
		};
	}, [focus, level]);
}
