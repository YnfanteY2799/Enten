import type { Rng } from "./noise.ts";

/** Mineral pigments and grounds shared by the four screens, picked from museum photographs. */
export const PIGMENT = {
	goldLight: "#e2c379",
	gold: "#cfa957",
	goldDeep: "#a9843a",
	goldShadow: "#8a6a2c",
	silk: "#d8cdb4",
	paper: "#e8dfc9",
	paperWarm: "#ddcfae",
	sumi: "#1d1b18",
	sumiSoft: "#3a3832",
	gofun: "#f3efe4",
	shu: "#c8402a",
	vermilion: "#d9542c",
	maple: "#c73b22",
	mapleOrange: "#e0722e",
	mapleYellow: "#e3a83a",
	ultramarine: "#1f4fa3",
	azurite: "#2a5d9c",
	gunjo: "#26457f",
	navy: "#18294f",
	malachite: "#3f7d55",
	malachiteLight: "#6c9a62",
	rokusho: "#4d7a4a",
	moss: "#55703a",
	bengara: "#8a3a2a",
	bark: "#6e3b2c",
	barkDark: "#3d221a",
	riverDark: "#24201e",
	riverDeep: "#171619",
} as const;

function parse(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
	const c = (v: number): string =>
		Math.max(0, Math.min(255, Math.round(v)))
			.toString(16)
			.padStart(2, "0");
	return `#${c(r)}${c(g)}${c(b)}`;
}

export function rgba(hex: string, alpha: number): string {
	const [r, g, b] = parse(hex);
	return `rgba(${r},${g},${b},${alpha})`;
}

export function mix(a: string, b: string, t: number): string {
	const [ar, ag, ab] = parse(a);
	const [br, bg, bb] = parse(b);
	return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/** Nudge lightness and hue a little so hand-laid pigment never reads flat. */
export function vary(hex: string, rng: Rng, amount = 0.08): string {
	const [r, g, b] = parse(hex);
	const l = 1 + (rng() - 0.5) * 2 * amount;
	const s = (rng() - 0.5) * 40 * amount;
	return toHex(r * l + s, g * l, b * l - s);
}
