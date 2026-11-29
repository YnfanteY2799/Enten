import { createContext, useContext } from "react";
import { EASE_OUT } from "../motion.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Transition } from "motion/react";

/** Named entrance choreographies. `"auto"` picks from the active app palette. `"scene"` is an alias of `"sakura-scatter"`. */
export type EntranceName = "subtle" | "ink" | "shoji" | "sakura-scatter" | "scene" | "katana" | "goo" | "neon" | "none";

export type EntranceProp = "auto" | EntranceName;

export type EntranceTiming = {
	plate: { delay: number; duration: number; x: number };
	canvas: { delay: number; duration: number };
	enso: { delay: number; duration: number };
	mode: { delay: number; duration: number };
	navStart: number;
	navStagger: number;
	navDuration: number;
	navFromY: number;
	badgeAfter: number;
	badgePop: number;
	hashira: { delay: number; duration: number };
	season: { delay: number; duration: number };
	transfer: { delay: number; duration: number };
	footer: { delay: number; duration: number };
	reduceDuration: number;
	total: number;
};

const BASE: EntranceTiming = {
	plate: { delay: 0, duration: 0.55, x: -16 },
	canvas: { delay: 0.12, duration: 0.5 },
	enso: { delay: 0.08, duration: 0.52 },
	mode: { delay: 0.16, duration: 0.45 },
	navStart: 0.22,
	navStagger: 0.07,
	navDuration: 0.42,
	navFromY: 14,
	badgeAfter: 0.16,
	badgePop: 0.4,
	hashira: { delay: 0.68, duration: 0.42 },
	season: { delay: 0.42, duration: 0.44 },
	transfer: { delay: 0.52, duration: 0.45 },
	footer: { delay: 0.6, duration: 0.42 },
	reduceDuration: 0.2,
	total: 0.88,
};

function timing(partial: Partial<EntranceTiming> & { total: number }): EntranceTiming {
	return { ...BASE, ...partial, plate: { ...BASE.plate, ...(partial.plate ?? {}) } };
}

export const ENTRANCE_PRESETS: Record<Exclude<EntranceName, "none" | "scene">, EntranceTiming> = {
	subtle: BASE,
	ink: timing({
		plate: { delay: 0, duration: 0.62, x: -8 },
		canvas: { delay: 0.1, duration: 0.55 },
		enso: { delay: 0.12, duration: 0.62 },
		mode: { delay: 0.22, duration: 0.48 },
		navStart: 0.28,
		navStagger: 0.075,
		navDuration: 0.5,
		navFromY: 10,
		badgeAfter: 0.18,
		hashira: { delay: 0.72, duration: 0.45 },
		season: { delay: 0.46, duration: 0.48 },
		transfer: { delay: 0.56, duration: 0.48 },
		footer: { delay: 0.64, duration: 0.44 },
		total: 0.92,
	}),
	shoji: timing({
		plate: { delay: 0, duration: 0.7, x: -72 },
		canvas: { delay: 0.16, duration: 0.55 },
		enso: { delay: 0.2, duration: 0.5 },
		mode: { delay: 0.26, duration: 0.48 },
		navStart: 0.3,
		navStagger: 0.08,
		navDuration: 0.48,
		navFromY: 0,
		badgeAfter: 0.16,
		hashira: { delay: 0.74, duration: 0.42 },
		season: { delay: 0.5, duration: 0.45 },
		transfer: { delay: 0.58, duration: 0.46 },
		footer: { delay: 0.66, duration: 0.44 },
		total: 0.94,
	}),
	"sakura-scatter": timing({
		plate: { delay: 0, duration: 0.55, x: 0 },
		canvas: { delay: 0.04, duration: 0.6 },
		enso: { delay: 0.1, duration: 0.55 },
		mode: { delay: 0.2, duration: 0.5 },
		navStart: 0.2,
		navStagger: 0.08,
		navDuration: 0.62,
		navFromY: -24,
		badgeAfter: 0.18,
		hashira: { delay: 0.7, duration: 0.45 },
		season: { delay: 0.36, duration: 0.5 },
		transfer: { delay: 0.52, duration: 0.5 },
		footer: { delay: 0.62, duration: 0.48 },
		total: 0.92,
	}),
	katana: timing({
		plate: { delay: 0, duration: 0.42, x: 0 },
		canvas: { delay: 0.12, duration: 0.45 },
		enso: { delay: 0.18, duration: 0.4 },
		mode: { delay: 0.24, duration: 0.4 },
		navStart: 0.3,
		navStagger: 0.06,
		navDuration: 0.42,
		navFromY: -10,
		badgeAfter: 0.14,
		hashira: { delay: 0.62, duration: 0.36 },
		season: { delay: 0.4, duration: 0.4 },
		transfer: { delay: 0.48, duration: 0.4 },
		footer: { delay: 0.54, duration: 0.4 },
		total: 0.82,
	}),
	goo: timing({
		plate: { delay: 0, duration: 0.5, x: -10 },
		canvas: { delay: 0.1, duration: 0.48 },
		enso: { delay: 0.06, duration: 0.48 },
		mode: { delay: 0.22, duration: 0.5 },
		navStart: 0.24,
		navStagger: 0.085,
		navDuration: 0.58,
		navFromY: -36,
		badgeAfter: 0.16,
		hashira: { delay: 0.72, duration: 0.48 },
		season: { delay: 0.48, duration: 0.46 },
		transfer: { delay: 0.56, duration: 0.5 },
		footer: { delay: 0.64, duration: 0.46 },
		total: 0.94,
	}),
	neon: timing({
		plate: { delay: 0, duration: 0.58, x: 0 },
		canvas: { delay: 0.08, duration: 0.55 },
		enso: { delay: 0.16, duration: 0.5 },
		mode: { delay: 0.22, duration: 0.45 },
		navStart: 0.26,
		navStagger: 0.07,
		navDuration: 0.48,
		navFromY: 8,
		badgeAfter: 0.16,
		hashira: { delay: 0.66, duration: 0.42 },
		season: { delay: 0.4, duration: 0.45 },
		transfer: { delay: 0.5, duration: 0.45 },
		footer: { delay: 0.58, duration: 0.42 },
		total: 0.88,
	}),
};

/** @deprecated Use `getEntranceTiming("subtle")`. Kept as the default (subtle) table. */
export const ENTRANCE = ENTRANCE_PRESETS.subtle;

export const ENTRANCE_NAMES: Array<Exclude<EntranceName, "scene" | "none">> = [
	"subtle",
	"ink",
	"shoji",
	"sakura-scatter",
	"katana",
	"goo",
	"neon",
];

export const PALETTE_ENTRANCE: Record<EntenPalette, Exclude<EntranceName, "auto" | "none" | "scene">> = {
	shu: "ink",
	ai: "subtle",
	matcha: "shoji",
	sakura: "sakura-scatter",
	kinzumi: "katana",
	jazz: "goo",
	"jazz-night": "neon",
	tokyo: "katana",
	"tokyo-jazz": "ink",
	"tokyo-night": "neon",
	"tokyo-jazz-night": "neon",
};

export function normalizeEntrance(name: EntranceName): Exclude<EntranceName, "scene"> {
	return name === "scene" ? "sakura-scatter" : name;
}

export function resolveEntrancePreset(pref: EntranceProp, palette: EntenPalette): Exclude<EntranceName, "scene"> {
	if (pref === "auto") return PALETTE_ENTRANCE[palette] ?? "subtle";
	return normalizeEntrance(pref);
}

export function getEntranceTiming(name: EntranceName): EntranceTiming {
	const id = normalizeEntrance(name);
	if (id === "none") return { ...ENTRANCE_PRESETS.subtle, total: 0 };
	return ENTRANCE_PRESETS[id];
}

export type EntranceRole = "plate" | "canvas" | "header" | "mode" | "nav" | "hashira" | "season" | "transfer" | "footer" | "label";

export type EnterFrom = {
	x?: number;
	y?: number;
	blur?: boolean | number;
	rotate?: number;
	scale?: number;
	scaleX?: number;
	skewX?: number;
	clipPath?: string;
	opacity?: number;
};

export type EntranceState = {
	enabled: boolean;
	inView: boolean;
	done: boolean;
	reduce: boolean;
	preset: Exclude<EntranceName, "scene">;
	timing: EntranceTiming;
	navDelay: (index: number) => number;
	badgeDelay: (index: number) => number;
};

const idle: EntranceState = {
	enabled: false,
	inView: true,
	done: true,
	reduce: false,
	preset: "none",
	timing: ENTRANCE_PRESETS.subtle,
	navDelay: () => 0,
	badgeDelay: () => 0,
};

export const EntranceContext = createContext<EntranceState>(idle);

export function useEntrance(): EntranceState {
	return useContext(EntranceContext);
}

export function enterHidden(reduce: boolean, from: EnterFrom = {}): Record<string, number | string> {
	if (reduce) return { opacity: 0 };
	const next: Record<string, number | string> = { opacity: typeof from.opacity === "number" ? from.opacity : 0 };
	if (typeof from.x === "number") next.x = from.x;
	if (typeof from.y === "number") next.y = from.y;
	if (typeof from.rotate === "number") next.rotate = from.rotate;
	if (typeof from.scale === "number") next.scale = from.scale;
	if (typeof from.scaleX === "number") next.scaleX = from.scaleX;
	if (typeof from.skewX === "number") next.skewX = from.skewX;
	return next;
}

export function enterVisible(from: EnterFrom = {}): Record<string, number | string> {
	const next: Record<string, number | string> = { opacity: 1 };
	if (typeof from.x === "number") next.x = 0;
	if (typeof from.y === "number") next.y = 0;
	if (typeof from.rotate === "number") next.rotate = 0;
	if (typeof from.scale === "number") next.scale = 1;
	if (typeof from.scaleX === "number") next.scaleX = 1;
	if (typeof from.skewX === "number") next.skewX = 0;
	return next;
}

export function enterTransition(delay: number, duration: number, reduce: boolean, spring = false): Transition {
	if (reduce) return { duration: ENTRANCE_PRESETS.subtle.reduceDuration, ease: EASE_OUT, delay: 0 };
	return spring ? { type: "spring", stiffness: 280, damping: 20, mass: 0.9, delay } : { duration, ease: EASE_OUT, delay };
}

export function fromForRole(preset: Exclude<EntranceName, "scene">, role: EntranceRole, timing: EntranceTiming, index = 0): EnterFrom {
	switch (preset) {
		case "none":
			return {};
		case "ink":
			if (role === "plate") return { x: timing.plate.x, opacity: 0 };
			return role === "nav" || role === "mode" || role === "header" || role === "label"
				? { y: timing.navFromY, opacity: 0 }
				: { y: 10, opacity: 0 };
		case "shoji":
			if (role === "plate") return { x: timing.plate.x, opacity: 1 };
			return role === "nav" || role === "label" || role === "mode" ? { x: -14, scaleX: 0.86, opacity: 0 } : { x: -10, opacity: 0 };
		case "sakura-scatter": {
			if (role === "plate") return { opacity: 0 };
			const dir = (index % 5) - 2;
			const lift = role === "nav" ? -22 - (index % 3) * 8 : -16;
			return { x: dir * 16, y: lift, rotate: dir * 7, scale: 0.92, opacity: 0 };
		}
		case "katana":
			return role === "plate" ? { opacity: 1 } : { x: 18, y: -10, skewX: -8, opacity: 0 };
		case "goo":
			if (role === "plate") return { x: timing.plate.x, scale: 0.96, opacity: 0 };
			if (role === "nav") return { y: -40 - index * 2, scale: 0.72, opacity: 0 };
			return role === "header" ? { y: -8, scale: 0.9, opacity: 0 } : { y: -18, scale: 0.86, opacity: 0 };
		case "neon":
			return role === "plate" ? { opacity: 0 } : { y: 8, opacity: 0 };
		default:
			if (role === "plate") return { x: timing.plate.x, opacity: 0 };
			return role === "canvas" ? { opacity: 0 } : { y: role === "nav" ? timing.navFromY : 10, opacity: 0 };
	}
}

function roleTiming(role: EntranceRole, timing: EntranceTiming, index: number): { delay: number; duration: number; spring: boolean } {
	switch (role) {
		case "plate":
			return { delay: timing.plate.delay, duration: timing.plate.duration, spring: false };
		case "canvas":
			return { delay: timing.canvas.delay, duration: timing.canvas.duration, spring: false };
		case "header":
			return { delay: timing.enso.delay, duration: timing.enso.duration, spring: false };
		case "mode":
			return { delay: timing.mode.delay, duration: timing.mode.duration, spring: false };
		case "nav":
		case "label":
			return { delay: timing.navStart + index * timing.navStagger, duration: timing.navDuration, spring: false };
		case "hashira":
			return { delay: timing.hashira.delay, duration: timing.hashira.duration, spring: false };
		case "season":
			return { delay: timing.season.delay, duration: timing.season.duration, spring: false };
		case "transfer":
			return { delay: timing.transfer.delay, duration: timing.transfer.duration, spring: false };
		case "footer":
			return { delay: timing.footer.delay, duration: timing.footer.duration, spring: false };
	}
}

function settledVisible(from: EnterFrom): Record<string, number | string> {
	return enterVisible(from);
}

function reduceSettled(from: EnterFrom): Record<string, number | string> {
	return {
		opacity: 1,
		...(typeof from.x === "number" ? { x: 0 } : {}),
		...(typeof from.y === "number" ? { y: 0 } : {}),
		...(typeof from.rotate === "number" ? { rotate: 0 } : {}),
		...(typeof from.scale === "number" ? { scale: 1 } : {}),
		...(typeof from.scaleX === "number" ? { scaleX: 1 } : {}),
		...(typeof from.skewX === "number" ? { skewX: 0 } : {}),
	};
}

export function useEnterProps(
	delay: number,
	duration: number,
	from: EnterFrom = {},
	opts?: { spring?: boolean; presetOverride?: Exclude<EntranceName, "scene"> },
): {
	initial: false | Record<string, number | string | Array<number> | Array<string>>;
	animate?: Record<string, number | string | Array<number> | Array<string>>;
	transition?: Transition;
} {
	const { enabled, inView, done, reduce, preset } = useEntrance();
	const hidden = enterHidden(reduce, from);
	const settled = reduce ? reduceSettled(from) : settledVisible(from);
	if (!enabled) return { initial: false };
	if (done) return { initial: false, animate: settled };

	const activePreset = opts?.presetOverride ?? preset;
	let animate: Record<string, number | string | Array<number> | Array<string>> = inView ? settled : hidden;
	if (!reduce && inView && activePreset === "neon" && typeof settled.opacity === "number") {
		animate = { ...settled, opacity: [0, 1, 0.18, 1] };
	}

	return {
		initial: hidden,
		animate,
		transition: neonTransition(activePreset, inView ? delay : 0, duration, reduce, opts?.spring),
	};
}

function neonTransition(preset: Exclude<EntranceName, "scene">, delay: number, duration: number, reduce: boolean, spring?: boolean): Transition {
	if (reduce) return enterTransition(0, duration, true);
	if (preset === "neon") {
		return { duration, ease: EASE_OUT, delay, times: [0, 0.22, 0.38, 1] };
	}
	if (preset === "goo" && spring) {
		return enterTransition(delay, duration, false, true);
	}
	return enterTransition(delay, duration, false, spring);
}

export function useRoleEnter(role: EntranceRole, index = 0): ReturnType<typeof useEnterProps> {
	const { timing, preset } = useEntrance();
	const from = fromForRole(preset, role, timing, index);
	const slot = roleTiming(role, timing, index);
	const spring = preset === "goo" && (role === "nav" || role === "mode" || role === "header");
	return useEnterProps(slot.delay, slot.duration, from, { spring });
}

export function makeEnterProps(state: EntranceState, role: EntranceRole, index = 0): ReturnType<typeof useEnterProps> {
	const { enabled, inView, done, reduce, preset, timing } = state;
	const from = fromForRole(preset, role, timing, index);
	const slot = roleTiming(role, timing, index);
	const spring = preset === "goo" && (role === "nav" || role === "mode" || role === "header");
	const hidden = enterHidden(reduce, from);
	const settled = reduce ? reduceSettled(from) : settledVisible(from);
	if (!enabled) return { initial: false };
	if (done) return { initial: false, animate: settled };
	let animate: Record<string, number | string | Array<number> | Array<string>> = inView ? settled : hidden;
	if (!reduce && inView && preset === "neon" && typeof settled.opacity === "number") {
		animate = { ...settled, opacity: [0, 1, 0.18, 1] };
	}
	return {
		initial: hidden,
		animate,
		transition: neonTransition(preset, inView ? slot.delay : 0, slot.duration, reduce, spring),
	};
}
