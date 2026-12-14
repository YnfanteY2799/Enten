import { flushSync } from "react-dom";

/** Viewport point the reveal grows from, usually the centre of the toggle button. */
export type ThemeOrigin = { x: number; y: number };

/** Softness of the reveal's leading edge, px. */
const FEATHER = 96;
const DURATION_MS = 620;
const EASING = "cubic-bezier(0.65, 0, 0.35, 1)";
const FADE_MS = 180;
const FALLBACK_MS = 240;

/** Palette change: a soft top-to-bottom wipe, so the sidebar scene dissolves into the next one over its whole height. */
const WIPE_FEATHER = 280;
const WIPE_MS = 820;
const WIPE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const VARIANTS = ["theme-fade", "theme-reveal", "palette-wipe"] as const;
type Variant = (typeof VARIANTS)[number];

/** The newest switch; an older one finishing late must not clear the newer one's classes. */
let latest = 0;

function farthestCorner(origin: ThemeOrigin): number {
	return Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y));
}

/**
 * Let MutationObservers and effects that follow the theme run before the new frame is captured: the palette watcher
 * (`useAppPalette`) re-renders on one task, and the seasonal canvas swaps scene in the effect that follows.
 */
async function settle(): Promise<void> {
	for (let pass = 0; pass < 3; pass += 1)
		await new Promise<void>((resolve): void => {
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
 * Run `apply` inside a root View Transition. Shared by the light/dark reveal and the palette wipe.
 * While it runs `html.theme-switching` turns off CSS transitions, so nothing (including the `--primary` glide) staggers behind the swap.
 * `play` drives the incoming snapshot once the transition is ready. A second call mid-flight takes over; both swaps still apply in order.
 */
function runViewTransition(apply: () => void, variant: Variant, play: () => void, vars: Record<string, string> = {}): void {
	const root = document.documentElement;
	latest += 1;
	const token = latest;
	root.classList.remove(...VARIANTS);
	root.classList.add("theme-switching", variant);
	for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);

	const transition = document.startViewTransition(async (): Promise<void> => {
		flushSync(apply);
		await settle();
	});

	function release(): void {
		if (token !== latest) return;
		root.classList.remove("theme-switching", ...VARIANTS);
		for (const name of Object.keys(vars)) root.style.removeProperty(name);
	}

	void transition.ready.then(play, (): void => {});
	void transition.finished.then(release, release);
}

function fadeIn(): void {
	document.documentElement.animate({ opacity: [0, 1] }, { duration: FADE_MS, easing: "ease-out", pseudoElement: "::view-transition-new(root)" });
}

/**
 * Switch the theme with one deliberate motion instead of a hard cut.
 * `apply` must change the theme state (it runs synchronously inside the swap, so `<html>` carries the new class when the new frame is captured).
 *
 * - View Transitions: a circular reveal of the new theme grows from `origin` (the toggle), feathered at its edge, about 0.6s.
 * - Reduced motion: the same API, but a short plain cross-fade; with no API, an instant swap.
 * - No View Transitions API: a quick fade over a veil of the old page colour.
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
	const at = origin ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };

	function reveal(): void {
		if (reduce) {
			fadeIn();
			return;
		}
		const end = farthestCorner(at) + FEATHER;
		const options = { duration: DURATION_MS, easing: EASING, fill: "forwards", pseudoElement: "::view-transition-new(root)" } as const;
		if (CSS.supports("mask-image", "radial-gradient(#000, transparent)"))
			document.documentElement.animate({ "--theme-r": ["0px", `${String(end)}px`] }, options);
		else
			document.documentElement.animate(
				{ clipPath: [`circle(0px at ${String(at.x)}px ${String(at.y)}px)`, `circle(${String(end)}px at ${String(at.x)}px ${String(at.y)}px)`] },
				options,
			);
	}

	runViewTransition(apply, reduce ? "theme-fade" : "theme-reveal", reveal, { "--theme-x": `${String(at.x)}px`, "--theme-y": `${String(at.y)}px` });
}

/**
 * Switch the app palette with a soft top-to-bottom wipe of the whole page, so the sidebar's animated scene dissolves into the next
 * one while every colour (cards, borders, text, accents) changes in the same frame, instead of snapping one control at a time.
 * `apply` must write `html[data-palette]` synchronously.
 *
 * - View Transitions: ~0.8s wipe; the old frame is a snapshot, the new one stays live.
 * - Reduced motion: a 180ms cross-fade. No View Transitions API: a plain swap (an opaque veil would blank the page); the sidebar scene still cross-fades by itself (`SidebarScene`).
 *
 * @example
 * ```ts
 * transitionPalette(() => writeAppPalette("jazz"));
 * ```
 */
export function transitionPalette(apply: () => void): void {
	const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (typeof document.startViewTransition !== "function") {
		flushSync(apply);
		return;
	}

	function wipe(): void {
		if (reduce) {
			fadeIn();
			return;
		}
		const end = window.innerHeight + WIPE_FEATHER;
		const options = { duration: WIPE_MS, easing: WIPE_EASING, fill: "forwards", pseudoElement: "::view-transition-new(root)" } as const;
		if (CSS.supports("mask-image", "linear-gradient(#000, transparent)"))
			document.documentElement.animate({ "--palette-p": ["0px", `${String(end)}px`] }, options);
		else document.documentElement.animate({ clipPath: ["inset(0 0 100% 0)", "inset(0 0 0 0)"] }, options);
	}

	runViewTransition(apply, reduce ? "theme-fade" : "palette-wipe", wipe);
}
