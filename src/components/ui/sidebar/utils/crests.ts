import type { SceneId } from "../../animated/backgrounds/seasonal/utils/types.ts";

/**
 * Crests: the small piece of the sidebar scene that the active pill carries at its right end.
 *
 * Every crest is drawn on a 88 × 40 grid, right-aligned and as tall as the crest box (the pill plus the 0.5rem it rises
 * above it), so one unit is 2.5% of that height (`u()`): the same art fits the 40px rows, the 36px dense rows and the 32px child rows.
 * Colours are four tokens per scene, light and dark, set as `--k1`…`--k4` on the crest.
 */

export type CrestArtId =
	| "blossom"
	| "torii"
	| "noren"
	| "icon"
	| "chawan"
	| "record"
	| "skyline"
	| "flowers"
	| "moonFlowers"
	| "dunes"
	| "nightDunes"
	| "holly"
	| "pumpkin"
	| "sunrise"
	| "tanzaku"
	| "snow"
	| "maple"
	| "grass"
	| "goldfish"
	| "spiderLily"
	| "flame"
	| "lilyPad"
	| "storm"
	| "anvil"
	| "quench";

/** How a mote moves. Each one loops for as long as the crest is shown. */
export type MoteKind = "fall" | "rise" | "twinkle" | "glow" | "sweep" | "drift" | "flit" | "ripple" | "rain";

export type MoteGlyph =
	| "petal"
	| "flake"
	| "dot"
	| "note"
	| "star"
	| "glow"
	| "streak"
	| "rain"
	| "leaf"
	| "steam"
	| "ring"
	| "bat"
	| "butterfly"
	| "swallow"
	| "seed"
	| "feather"
	| "bolt";

export type Tone = "k1" | "k2" | "k3" | "k4";

export type Mote = {
	kind: MoteKind;
	glyph: MoteGlyph;
	/** Start point, in grid units from the crest's right edge and top. */
	x: number;
	y: number;
	/** Glyph size in grid units. */
	s: number;
	c: Tone;
	/** Seconds after the crest lands before this mote first moves. */
	d: number;
};

type Inks = readonly [string, string, string, string];

export type Crest = { art: CrestArtId; light: Inks; dark: Inks; motes: ReadonlyArray<Mote> };

/** Grid units to a length that follows the pill's height. The crest is a size container. */
export function u(n: number): string {
	return `${String(n * 2.5)}cqh`;
}

type Loop = { transform: Array<string>; opacity: Array<number>; duration: number; gap: number; linear?: boolean };

/** Where the four keyframes of every loop fall. */
export const LOOP_TIMES = [0, 0.2, 0.75, 1];

/** Four keyframes per kind, all on `transform` and `opacity`, so a mote is painted once and then only moved. */
export const LOOPS: Record<MoteKind, Loop> = {
	fall: {
		transform: [
			"translate(0px,-6px) rotate(0deg)",
			"translate(-5px,4px) rotate(50deg)",
			"translate(-15px,22px) rotate(150deg)",
			"translate(-21px,34px) rotate(210deg)",
		],
		opacity: [0, 1, 0.9, 0],
		duration: 3.8,
		gap: 1.1,
	},
	rise: {
		transform: ["translate(0px,0px) scale(0.7)", "translate(3px,-7px) scale(0.9)", "translate(-3px,-19px) scale(1)", "translate(-6px,-27px) scale(1.05)"],
		opacity: [0, 1, 0.85, 0],
		duration: 2.9,
		gap: 0.9,
	},
	twinkle: { transform: ["scale(0.3)", "scale(1)", "scale(0.9)", "scale(0.3)"], opacity: [0, 1, 0.8, 0], duration: 2.6, gap: 1.7 },
	glow: {
		transform: ["translate(0px,0px)", "translate(-3px,-2px)", "translate(-6px,1px)", "translate(-9px,-2px)"],
		opacity: [0, 0.95, 0.8, 0],
		duration: 3.4,
		gap: 1.3,
	},
	sweep: {
		transform: ["translateX(26px)", "translateX(4px)", "translateX(-44px)", "translateX(-84px)"],
		opacity: [0, 1, 1, 0],
		duration: 1.5,
		gap: 2.6,
		linear: true,
	},
	drift: {
		transform: [
			"translate(12px,0px) rotate(0deg)",
			"translate(-6px,-5px) rotate(40deg)",
			"translate(-30px,2px) rotate(100deg)",
			"translate(-58px,-6px) rotate(150deg)",
		],
		opacity: [0, 1, 1, 0],
		duration: 5.2,
		gap: 0.8,
	},
	flit: {
		transform: ["translate(18px,4px)", "translate(-6px,-3px)", "translate(-34px,4px)", "translate(-68px,-4px)"],
		opacity: [0, 1, 1, 0],
		duration: 3.6,
		gap: 4.4,
	},
	ripple: { transform: ["scale(0.25)", "scale(0.8)", "scale(1.35)", "scale(1.6)"], opacity: [0, 0.9, 0.35, 0], duration: 2.6, gap: 0.6 },
	rain: {
		transform: ["translate(0px,-10px)", "translate(-2px,2px)", "translate(-4px,18px)", "translate(-6px,30px)"],
		opacity: [0, 0.8, 0.8, 0],
		duration: 0.9,
		gap: 0.55,
		linear: true,
	},
};

const PETALS: ReadonlyArray<Mote> = [
	{ kind: "fall", glyph: "petal", x: 14, y: 6, s: 3.2, c: "k4", d: 0 },
	{ kind: "fall", glyph: "petal", x: 30, y: 4, s: 2.6, c: "k4", d: 1.5 },
	{ kind: "fall", glyph: "petal", x: 6, y: 12, s: 2.8, c: "k4", d: 2.7 },
];

const SNOW: ReadonlyArray<Mote> = [
	{ kind: "fall", glyph: "dot", x: 10, y: 2, s: 1.6, c: "k4", d: 0 },
	{ kind: "fall", glyph: "dot", x: 24, y: 0, s: 1.2, c: "k4", d: 0.9 },
	{ kind: "fall", glyph: "dot", x: 36, y: 4, s: 1.4, c: "k4", d: 1.8 },
	{ kind: "fall", glyph: "dot", x: 4, y: 6, s: 1.1, c: "k4", d: 2.6 },
];

const GOLD: ReadonlyArray<Mote> = [
	{ kind: "fall", glyph: "flake", x: 12, y: 4, s: 2, c: "k4", d: 0.2 },
	{ kind: "fall", glyph: "flake", x: 26, y: 2, s: 1.6, c: "k4", d: 1.6 },
	{ kind: "fall", glyph: "flake", x: 4, y: 8, s: 1.8, c: "k4", d: 2.9 },
];

const NOTES: ReadonlyArray<Mote> = [
	{ kind: "rise", glyph: "note", x: 26, y: 26, s: 6, c: "k4", d: 0.1 },
	{ kind: "rise", glyph: "note", x: 34, y: 30, s: 5, c: "k4", d: 1.1 },
	{ kind: "rise", glyph: "note", x: 20, y: 30, s: 5.4, c: "k4", d: 2.1 },
];

const RAIN: ReadonlyArray<Mote> = [
	{ kind: "rain", glyph: "rain", x: 8, y: 2, s: 6, c: "k4", d: 0 },
	{ kind: "rain", glyph: "rain", x: 20, y: 0, s: 5, c: "k4", d: 0.35 },
	{ kind: "rain", glyph: "rain", x: 30, y: 3, s: 6, c: "k4", d: 0.7 },
	{ kind: "rain", glyph: "rain", x: 14, y: 6, s: 4, c: "k4", d: 1.05 },
];

const WINDOWS: ReadonlyArray<Mote> = [
	{ kind: "twinkle", glyph: "glow", x: 11, y: 14, s: 3, c: "k2", d: 0.4 },
	{ kind: "twinkle", glyph: "glow", x: 25, y: 22, s: 2.6, c: "k2", d: 1.9 },
];

const TRAILS: ReadonlyArray<Mote> = [
	{ kind: "sweep", glyph: "streak", x: 0, y: 34, s: 10, c: "k4", d: 0.3 },
	{ kind: "sweep", glyph: "streak", x: 0, y: 37, s: 7, c: "k4", d: 1.4 },
];

const STARS: ReadonlyArray<Mote> = [
	{ kind: "twinkle", glyph: "star", x: 30, y: 6, s: 3.2, c: "k4", d: 0.2 },
	{ kind: "twinkle", glyph: "star", x: 8, y: 4, s: 2.6, c: "k4", d: 1.3 },
	{ kind: "twinkle", glyph: "star", x: 20, y: 12, s: 2.2, c: "k4", d: 2.4 },
];

const FIREFLIES: ReadonlyArray<Mote> = [
	{ kind: "glow", glyph: "glow", x: 30, y: 24, s: 3.6, c: "k4", d: 0.3 },
	{ kind: "glow", glyph: "glow", x: 12, y: 30, s: 3, c: "k4", d: 1.5 },
	{ kind: "glow", glyph: "glow", x: 22, y: 14, s: 3.2, c: "k4", d: 2.6 },
];

/** Shared by the four Tokyo-style skylines: only the inks and what falls or rises differ. */
function skyline(light: Inks, dark: Inks, motes: ReadonlyArray<Mote>): Crest {
	return { art: "skyline", light, dark, motes };
}

const BLOSSOM: Crest = {
	art: "blossom",
	light: ["#f2a7bf", "#8a6a6e", "#d9577f", "#ee9fb8"],
	dark: ["#f4b6c9", "#b89a9e", "#e46a90", "#f7c3d3"],
	motes: PETALS,
};

export const CRESTS: Record<SceneId, Crest> = {
	sakura: BLOSSOM,
	spring: BLOSSOM,
	shu: {
		art: "torii",
		light: ["#d2452b", "#3a2a26", "#b98a7a", "#c45a42"],
		dark: ["#e5603f", "#6a4438", "#a3786a", "#e98a6c"],
		motes: [
			{ kind: "ripple", glyph: "ring", x: 13, y: 33, s: 12, c: "k4", d: 0.2 },
			{ kind: "ripple", glyph: "ring", x: 13, y: 33, s: 12, c: "k4", d: 1.6 },
		],
	},
	ai: {
		art: "noren",
		light: ["#2f4f86", "#6f8fbf", "#e8eef8", "#26365c"],
		dark: ["#5a7ec0", "#8fb0e0", "#dce6f7", "#c9d6ee"],
		motes: [{ kind: "flit", glyph: "swallow", x: 6, y: 9, s: 5, c: "k4", d: 0.6 }],
	},
	kinzumi: { art: "icon", light: ["#d23a1f", "#191816", "#7d838c", "#c19a3e"], dark: ["#ee4b2c", "#4b4f60", "#cfd4dc", "#e0bd6a"], motes: GOLD },
	matcha: {
		art: "chawan",
		light: ["#6f9a3a", "#5c4a3c", "#b9d38a", "#8a8a7a"],
		dark: ["#8dbb52", "#a58a72", "#cfe3a6", "#d0d0c0"],
		motes: [
			{ kind: "rise", glyph: "steam", x: 18, y: 14, s: 6, c: "k4", d: 0 },
			{ kind: "rise", glyph: "steam", x: 13, y: 15, s: 5, c: "k4", d: 1.4 },
		],
	},
	jazz: { art: "record", light: ["#2e2119", "#b8956a", "#b0521a", "#8a4a16"], dark: ["#120c08", "#c9a878", "#d0743a", "#f0c987"], motes: NOTES },
	"jazz-night": { art: "record", light: ["#1c1830", "#e0559a", "#e8b866", "#2aa7b8"], dark: ["#0c0a18", "#ff6fb5", "#ffd07a", "#5ee3f0"], motes: NOTES },
	tokyo: skyline(["#4a4e5e", "#e0a040", "#9aa3b8", "#6f7fa0"], ["#2a2f40", "#ffc860", "#6f7b96", "#9fb3d8"], [...RAIN, ...WINDOWS]),
	"tokyo-night": skyline(["#2a2f52", "#7a8cff", "#e05a8a", "#7a88b8"], ["#1c2040", "#9aa8ff", "#ff7aa8", "#a9b6e8"], [...RAIN, ...WINDOWS]),
	"tokyo-jazz": skyline(["#463a34", "#e0a040", "#b0521a", "#8a4a16"], ["#241c18", "#ffc860", "#d0743a", "#f0c987"], [...NOTES, ...WINDOWS]),
	"tokyo-jazz-night": skyline(["#22303e", "#e8b040", "#2a8aa8", "#2a8aa8"], ["#141c26", "#f6c454", "#4ab8d8", "#6fd0ea"], [...NOTES, ...RAIN.slice(0, 2)]),
	akira: skyline(["#8a8a94", "#e0b040", "#d0302a", "#d0302a"], ["#3c3c48", "#f0c860", "#ff4a3c", "#ff4a3c"], [...TRAILS, ...WINDOWS.slice(0, 1)]),
	"akira-night": skyline(["#2c2440", "#39d0e0", "#ff3a5a", "#ff3a5a"], ["#1a1430", "#4ee8f8", "#ff4f6e", "#ff5a78"], [...TRAILS, ...WINDOWS]),
	frieren: {
		art: "flowers",
		light: ["#7d9fd8", "#6f9a5a", "#e8c860", "#7f9fd6"],
		dark: ["#a9c3f0", "#86b070", "#f5dc88", "#e9eef8"],
		motes: [
			{ kind: "flit", glyph: "butterfly", x: 4, y: 8, s: 4.4, c: "k4", d: 0.8 },
			{ kind: "fall", glyph: "petal", x: 22, y: 6, s: 2.4, c: "k1", d: 2 },
		],
	},
	"frieren-night": {
		art: "moonFlowers",
		light: ["#5d74b0", "#4a6a5a", "#c9b46a", "#93a83a"],
		dark: ["#8ea6e0", "#5e8070", "#f3e6b8", "#e4f59a"],
		motes: FIREFLIES,
	},
	journey: {
		art: "dunes",
		light: ["#e0b47a", "#c98a4a", "#e06a3a", "#a8703f"],
		dark: ["#b07a44", "#8e5a30", "#f08a50", "#f0d0a0"],
		motes: [
			{ kind: "drift", glyph: "seed", x: 4, y: 14, s: 3.4, c: "k4", d: 0.3 },
			{ kind: "drift", glyph: "seed", x: 0, y: 22, s: 2.8, c: "k4", d: 2.4 },
		],
	},
	"journey-night": { art: "nightDunes", light: ["#5a648c", "#3a4166", "#c9b680", "#4a5a96"], dark: ["#4a5684", "#37416c", "#f3e7c0", "#f0ecd8"], motes: STARS },
	christmas: {
		art: "holly",
		light: ["#2f7a4a", "#c9302c", "#d8a836", "#9ab0cc"],
		dark: ["#4a9a64", "#e84a44", "#f0c450", "#eef4ff"],
		motes: [...SNOW, { kind: "twinkle", glyph: "star", x: 6, y: 5, s: 4, c: "k3", d: 0.6 }],
	},
	halloween: {
		art: "pumpkin",
		light: ["#e07a26", "#4a3a2a", "#ffe27a", "#3a2a48"],
		dark: ["#f08a30", "#6b5a40", "#ffe070", "#a58ad0"],
		motes: [{ kind: "flit", glyph: "bat", x: 6, y: 6, s: 5.2, c: "k4", d: 0.7 }],
	},
	shogatsu: { art: "sunrise", light: ["#d8402a", "#c9a04a", "#e8cc80", "#b8902e"], dark: ["#ea5a3e", "#e0bd6a", "#f0d690", "#e8c878"], motes: GOLD },
	tanabata: { art: "tanzaku", light: ["#4f8a4a", "#d86a8a", "#4a8ac0", "#3d5fae"], dark: ["#6aa862", "#e889a6", "#6aa8de", "#e4ebff"], motes: STARS },
	winter: {
		art: "snow",
		light: ["#c8d6e8", "#6f8ab0", "#9ab0cc", "#8aa2c4"],
		dark: ["#4a5a74", "#c8d8f0", "#8aa0c0", "#eef4ff"],
		motes: [...SNOW, { kind: "fall", glyph: "dot", x: 18, y: 8, s: 1.3, c: "k4", d: 3.2 }],
	},
	autumn: {
		art: "maple",
		light: ["#d2542a", "#e0a030", "#8a4a2a", "#d2542a"],
		dark: ["#e8683a", "#f0b844", "#b06a44", "#e8683a"],
		motes: [
			{ kind: "fall", glyph: "leaf", x: 16, y: 4, s: 4, c: "k1", d: 0.2 },
			{ kind: "fall", glyph: "leaf", x: 30, y: 2, s: 3.4, c: "k2", d: 1.7 },
			{ kind: "fall", glyph: "leaf", x: 6, y: 8, s: 3, c: "k1", d: 3 },
		],
	},
	summer: { art: "grass", light: ["#5a8a4a", "#3e6a3a", "#c9b46a", "#93a83a"], dark: ["#6fa45e", "#4e7e48", "#f3e6b8", "#e4f59a"], motes: FIREFLIES },
	// The seven blades, each after its scene: the pond, the flower field, the fire, the lily pond, the storm, the forge, the quench
	enten: {
		art: "goldfish",
		light: ["#c8321e", "#1e4a5c", "#d89a2a", "#7fa4ae"],
		dark: ["#ff6a45", "#1d2b3a", "#e8b450", "#9fb4cc"],
		motes: [
			{ kind: "ripple", glyph: "ring", x: 14, y: 30, s: 10, c: "k4", d: 0.4 },
			{ kind: "rise", glyph: "dot", x: 22, y: 30, s: 1.4, c: "k4", d: 1.2 },
			{ kind: "rise", glyph: "dot", x: 10, y: 34, s: 1.1, c: "k4", d: 2.4 },
		],
	},
	magatsumi: {
		art: "spiderLily",
		light: ["#c4162e", "#18111a", "#3a5a34", "#a1142f"],
		dark: ["#ff3a5c", "#4a3a52", "#4a7a4e", "#ff7a90"],
		motes: [
			{ kind: "flit", glyph: "butterfly", x: 8, y: 8, s: 5, c: "k2", d: 0.6 },
			{ kind: "fall", glyph: "petal", x: 18, y: 6, s: 2.6, c: "k4", d: 1.4 },
			{ kind: "fall", glyph: "petal", x: 32, y: 10, s: 2.2, c: "k4", d: 2.8 },
		],
	},
	tobimune: {
		art: "flame",
		light: ["#c4480e", "#1a130e", "#e8a030", "#e06a20"],
		dark: ["#ff7d33", "#3a2c26", "#ffc65a", "#ffb066"],
		motes: [
			{ kind: "rise", glyph: "glow", x: 14, y: 22, s: 2.4, c: "k4", d: 0.2 },
			{ kind: "rise", glyph: "glow", x: 26, y: 26, s: 2, c: "k3", d: 1.3 },
			{ kind: "rise", glyph: "feather", x: 20, y: 20, s: 5, c: "k2", d: 2.2 },
		],
	},
	koyoi: {
		art: "lilyPad",
		light: ["#2c6b5f", "#9cb8b0", "#f2f5ee", "#c79a1c"],
		dark: ["#2e5a50", "#1c3a40", "#f4f6f2", "#f2d35a"],
		motes: [
			{ kind: "glow", glyph: "glow", x: 26, y: 18, s: 3, c: "k4", d: 0.3 },
			{ kind: "glow", glyph: "glow", x: 12, y: 24, s: 2.6, c: "k4", d: 1.6 },
			{ kind: "ripple", glyph: "ring", x: 30, y: 33, s: 9, c: "k3", d: 1 },
		],
	},
	kuregumo: {
		art: "storm",
		light: ["#8a94aa", "#4f5a70", "#f0b820", "#4f5a70"],
		dark: ["#3a4660", "#252e42", "#ffe07a", "#8ea6d0"],
		motes: [
			{ kind: "rain", glyph: "rain", x: 8, y: 22, s: 6, c: "k4", d: 0 },
			{ kind: "rain", glyph: "rain", x: 20, y: 24, s: 5, c: "k4", d: 0.4 },
			{ kind: "rain", glyph: "rain", x: 28, y: 22, s: 6, c: "k4", d: 0.75 },
			{ kind: "twinkle", glyph: "bolt", x: 34, y: 14, s: 6, c: "k3", d: 1.8 },
		],
	},
	mumei: {
		art: "anvil",
		light: ["#e06a20", "#34373c", "#f0a040", "#e06a20"],
		dark: ["#ffb066", "#4a4d55", "#ffd28a", "#ff9a4a"],
		motes: [
			{ kind: "rise", glyph: "glow", x: 16, y: 16, s: 2, c: "k4", d: 0.3 },
			{ kind: "rise", glyph: "glow", x: 10, y: 18, s: 1.6, c: "k3", d: 1.1 },
			{ kind: "twinkle", glyph: "star", x: 22, y: 12, s: 3, c: "k3", d: 2 },
		],
	},
	"mumei-night": {
		art: "quench",
		light: ["#e06a20", "#275a80", "#9cc2dc", "#8aa0b8"],
		dark: ["#ff9150", "#1a3048", "#7fbbe8", "#c8d6e8"],
		motes: [
			{ kind: "rise", glyph: "steam", x: 16, y: 20, s: 6, c: "k4", d: 0.2 },
			{ kind: "rise", glyph: "steam", x: 24, y: 22, s: 5, c: "k4", d: 1.6 },
			{ kind: "ripple", glyph: "ring", x: 15, y: 30, s: 9, c: "k3", d: 0.9 },
		],
	},
};
