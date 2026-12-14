import { flushSync } from "react-dom";

/** Viewport point the reveal grows from, usually the centre of the toggle button. */
export type ThemeOrigin = { x: number; y: number };

/** Softness of the reveal's leading edge, px. */
const FEATHER = 96;
const DURATION_MS = 620;
const EASING = "cubic-bezier(0.65, 0, 0.35, 1)";
const FADE_MS = 180;
const FALLBACK_MS = 240;

/** The newest switch; an older one finishing late must not clear the newer one's classes. */
let latest = 0;

function farthestCorner(origin: ThemeOrigin): number {
	return Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y));
}

/** Let MutationObservers and effects that follow the theme (the seasonal canvas, palette watchers) run before the new frame is captured. */
function settle(): Promise<void> {
	return new Promise((resolve): void => {
		setTimeout(resolve, 0);
	});
}

/** No View Transitions API: a veil of the old page colour that fades off the new theme. */
function veilFade(apply: () => void): void {
	const veil = document.createElement("div");
	veil.style.cssText = `position:fixed;inset:0;z-index:2147483000;pointer-events:none;background:${getComputedStyle(document.body).backgroundColor}`;
	document.body.append(veil);
	flushSync(apply);
	const fade = veil.animate({ opacity: [1, 0] }, { duration: FALLBACK_MS, easing: "ease-out" });
	void fade.finished.then(
		(): void => veil.remove(),
		(): void => veil.remove(),
	);
}

/**
 * Switch the theme with one deliberate motion instead of a hard cut.
 * `apply` must change the theme state (it runs synchronously inside the swap, so `<html>` carries the new class when the new frame is captured).
 *
 * - View Transitions: a circular reveal of the new theme grows from `origin` (the toggle), feathered at its edge, about 0.6s.
 * - Reduced motion: the same API, but a short plain cross-fade; with no API, an instant swap.
 * - No View Transitions API: a quick fade over a veil of the old page colour.
 *
 * While it runs `html.theme-switching` turns off CSS transitions, so nothing (including the `--primary` glide) staggers behind the swap.
 * A second call mid-flight takes over; both swaps still apply in order.
 *
 * @example
 * ```ts
 * transitionTheme(() => setTheme("dark"), { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
 * ```
 */
export function transitionTheme(apply: () => void, origin?: ThemeOrigin): void {
	const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (typeof document.startViewTransition !== "function") {
		if (reduce) flushSync(apply);
		else veilFade(apply);
		return;
	}
	const root = document.documentElement;
	const at = origin ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
	const variant = reduce ? "theme-fade" : "theme-reveal";
	latest += 1;
	const token = latest;
	root.classList.remove("theme-fade", "theme-reveal");
	root.classList.add("theme-switching", variant);
	root.style.setProperty("--theme-x", `${String(at.x)}px`);
	root.style.setProperty("--theme-y", `${String(at.y)}px`);

	const transition = document.startViewTransition(async (): Promise<void> => {
		flushSync(apply);
		await settle();
	});

	function reveal(): void {
		if (reduce) {
			root.animate({ opacity: [0, 1] }, { duration: FADE_MS, easing: "ease-out", pseudoElement: "::view-transition-new(root)" });
			return;
		}
		const end = farthestCorner(at) + FEATHER;
		const options = { duration: DURATION_MS, easing: EASING, fill: "forwards", pseudoElement: "::view-transition-new(root)" } as const;
		if (CSS.supports("mask-image", "radial-gradient(#000, transparent)")) root.animate({ "--theme-r": ["0px", `${String(end)}px`] }, options);
		else
			root.animate(
				{ clipPath: [`circle(0px at ${String(at.x)}px ${String(at.y)}px)`, `circle(${String(end)}px at ${String(at.x)}px ${String(at.y)}px)`] },
				options,
			);
	}

	function release(): void {
		if (token !== latest) return;
		root.classList.remove("theme-switching", "theme-fade", "theme-reveal");
		root.style.removeProperty("--theme-x");
		root.style.removeProperty("--theme-y");
	}

	void transition.ready.then(reveal, (): void => {});
	void transition.finished.then(release, release);
}
