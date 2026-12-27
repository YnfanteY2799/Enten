import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;

/** One observer for all the covers there are. */
function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (observer === null) {
		observer = new MutationObserver(() => {
			for (const one of listeners) one();
		});
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-mode", "data-palette"] });
	}
	return (): void => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		observer?.disconnect();
		observer = null;
	};
}

function read(): string {
	const { classList, dataset } = document.documentElement;
	return [classList.contains("dark") ? "dark" : "light", classList.contains("oled"), dataset.mode, dataset.palette].join(" ");
}

/**
 * Changes with the theme, the palette and the mode: a canvas that is painted once has to be painted again then. Starts with `dark` or `light`.
 *
 * Why not `useTheme`: it says *system*, and it answers before the page has its new colours.
 *
 * @example
 * ```ts
 * const dark = useInkKey().startsWith("dark");
 * ```
 */
export default function useInkKey(): string {
	return useSyncExternalStore(subscribe, read);
}
