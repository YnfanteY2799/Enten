import type { MutableRefObject } from "react";
import { packColor } from "./lightPalette.ts";
import type { AsciiSharksProps } from "../types.ts";

/**
 * Light / dark mode. The scene is rendered natively in both: the dark look is the original, and light mode is its own
 * palette (ink on paper) drawn by the same renderer: a scheme-aware tile and glyph colour path (lightPalette.ts, the
 * glyph atlas's second ink table), no canvas filters. This file decides which scheme to show and the colours of the two
 * pages: it follows the app (`<html>` class, `--background` per scheme, `prefers-color-scheme`), and a change of
 * scheme cross-fades in about 0.7 s (the renderer draws the frame in both schemes while the fade runs) without a remount.
 */

export type Scheme = "light" | "dark";
type RGB = [number, number, number];

export const DEFAULT_DARK_BG = "#000";
export const DEFAULT_LIGHT_BG = "#f3efe6";
/** seconds a change of scheme takes */
export const SCHEME_FADE_S = 0.7;

const toRgb = (css: string): RGB => {
	const p = packColor(css);
	return [(p & 255) / 255, ((p >> 8) & 255) / 255, ((p >> 16) & 255) / 255];
};
const toCss = (c: RGB) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

/** the scheme the page is in: <html class="light|dark"> (the app's ThemeProvider), then data-theme, then the OS */
export function htmlScheme(): Scheme {
	const root = document.documentElement;
	if (root.classList.contains("dark")) return "dark";
	if (root.classList.contains("light")) return "light";
	if (root.dataset.theme === "dark" || root.dataset.theme === "light") return root.dataset.theme;
	return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** the app's own background colour (`--background` on <html>), or null when the page has none */
function appBackground(): string | null {
	const v = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
	return v || null;
}

export interface SchemeState {
	/** advance the cross-fade; true while anything on the canvas is still changing */
	step: (dt: number) => boolean;
	/** the dark page's background and the light page's (CSS colours) */
	bgDark: () => string;
	bgLight: () => string;
	/** the background of the scheme that is mostly showing now */
	bg: () => string;
	/** the cross-fade position, 0 = dark … 1 = light */
	k: () => number;
	/** the scheme being shown or faded to */
	target: () => Scheme;
	/** more light than dark right now */
	isLight: () => boolean;
	dispose: () => void;
}

type Inputs = Pick<AsciiSharksProps, "colorScheme" | "background" | "backgroundLight" | "appColors">;

// the fade position survives the engine being rebuilt (a variant change), so it does not jump
const kept = new WeakMap<HTMLCanvasElement, number>();

export function createScheme(canvas: HTMLCanvasElement, live: MutableRefObject<Inputs>): SchemeState {
	let dirty = true;
	let seenKey = "";
	let target: Scheme = "dark";
	let darkBg: RGB = toRgb(DEFAULT_DARK_BG);
	let lightBg: RGB = toRgb(DEFAULT_LIGHT_BG);
	let k = kept.get(canvas) ?? -1;

	const mark = () => {
		dirty = true;
	};
	const mo = new MutationObserver(mark);
	mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-palette", "data-mode", "style"] });
	const mq = window.matchMedia("(prefers-color-scheme: dark)");
	mq.addEventListener("change", mark);

	// the last value seen for each side, so a fade can head for the right colour as soon as the page flips
	const seen: { light: string | null; dark: string | null } = { light: null, dark: null };

	const refresh = () => {
		const L = live.current;
		const page = htmlScheme();
		const want: Scheme = !L.colorScheme || L.colorScheme === "auto" ? page : L.colorScheme;
		const app = L.appColors === false ? null : appBackground();
		// a CSS variable only describes the scheme the page itself is in
		if (app) seen[page] = app;
		const darkCss = L.background ?? (seen.dark && L.appColors !== false ? seen.dark : DEFAULT_DARK_BG);
		const lightCss = L.backgroundLight ?? (seen.light && L.appColors !== false ? seen.light : DEFAULT_LIGHT_BG);
		darkBg = toRgb(darkCss);
		lightBg = toRgb(lightCss);
		target = want;
		if (k < 0) k = want === "light" ? 1 : 0;
	};

	const api: SchemeState = {
		step: (dt) => {
			const L = live.current;
			const key = `${L.colorScheme}|${L.background}|${L.backgroundLight}|${L.appColors}`;
			if (dirty || key !== seenKey) {
				dirty = false;
				seenKey = key;
				refresh();
			}
			const goal = target === "light" ? 1 : 0;
			const before = k;
			if (k < goal) k = Math.min(goal, k + dt / SCHEME_FADE_S);
			else if (k > goal) k = Math.max(goal, k - dt / SCHEME_FADE_S);
			kept.set(canvas, k);
			return k !== before || k !== goal;
		},
		bgDark: () => toCss(darkBg),
		bgLight: () => toCss(lightBg),
		bg: () => toCss(k > 0.5 ? lightBg : darkBg),
		k: () => k,
		target: () => target,
		isLight: () => k > 0.5,
		dispose: () => {
			mo.disconnect();
			mq.removeEventListener("change", mark);
		},
	};
	// the first frame is already in the right scheme: no fade at mount
	refresh();
	return api;
}
