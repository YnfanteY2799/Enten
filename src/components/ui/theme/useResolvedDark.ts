import { useEffect, useState } from "react";

import type { Theme } from "@/types/index.ts";

/**
 * Resolves Light / Dark / System to a boolean for nested palette previews.
 *
 * @example
 * ```tsx
 * const dark = useResolvedDark(theme);
 * ```
 */
export default function useResolvedDark(theme: Theme): boolean {
	// State
	const [systemDark, setSystemDark] = useState<boolean>(() =>
		typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)").matches : false,
	);

	// Effects
	useEffect(() => {
		if (theme !== "system") return;
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		function onChange(event: MediaQueryListEvent): void {
			setSystemDark(event.matches);
		}
		setSystemDark(media.matches);
		media.addEventListener("change", onChange);
		return (): void => media.removeEventListener("change", onChange);
	}, [theme]);

	return theme === "dark" || (theme === "system" && systemDark);
}
