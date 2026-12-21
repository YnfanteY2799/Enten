/**
 * WCAG AA contrast gate for Enten's theme combinations
 * (24 palettes × light|dark × anime|manga = 96, plus OLED dark = +48).
 *
 * Thresholds from `docs/reference/SPEC-technical.md` §16.1 / design-system.md:
 * - foreground on background ≥ 7:1
 * - muted text on background and card ≥ 4.5:1
 * - each mode ink as text on background ≥ 4.5:1
 * - ink-foreground on its ink ≥ 4.5:1
 *
 * Tokens are read from `src/css/app.css` so a retune that breaks AA fails here.
 *
 * Usage:
 *   bun run contrast
 *   bun tools/check-contrast.ts
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CSS_PATH = resolve(ROOT, "src/css/app.css");

const PALETTES = [
	"shu",
	"ai",
	"matcha",
	"sakura",
	"kinzumi",
	"jazz",
	"jazz-night",
	"tokyo",
	"tokyo-jazz",
	"tokyo-night",
	"tokyo-jazz-night",
	"frieren",
	"frieren-night",
	"journey",
	"journey-night",
	"akira",
	"akira-night",
	"enten",
	"magatsumi",
	"tobimune",
	"koyoi",
	"kuregumo",
	"mumei",
	"mumei-night",
] as const;

type PaletteId = (typeof PALETTES)[number];
type Base = "light" | "dark" | "oled";
type Mode = "anime" | "manga";
type ThemeBase = Exclude<Base, "oled">;

type Rgb = { r: number; g: number; b: number };

type ThemeTokens = {
	background: string;
	foreground: string;
	card: string;
	mutedForeground: string;
	anime: string;
	animeForeground: string;
	manga: string;
	mangaForeground: string;
};

const REQUIRED: ReadonlyArray<keyof ThemeTokens> = [
	"background",
	"foreground",
	"card",
	"mutedForeground",
	"anime",
	"animeForeground",
	"manga",
	"mangaForeground",
];

type Failure = {
	palette: PaletteId;
	base: Base;
	mode: Mode;
	pair: string;
	ratio: number;
	needed: number;
	fg: string;
	bg: string;
};

function channel(value: number): number {
	const s = value / 255;
	return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (WCAG 2.x). */
export function relativeLuminance(rgb: Rgb): number {
	return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Contrast ratio of two sRGB colours (WCAG 2.x). Always ≥ 1. */
export function contrastRatio(a: Rgb, b: Rgb): number {
	const la = relativeLuminance(a);
	const lb = relativeLuminance(b);
	const lighter = Math.max(la, lb);
	const darker = Math.min(la, lb);
	return (lighter + 0.05) / (darker + 0.05);
}

export function parseHex(hex: string): Rgb {
	const raw = hex.trim().replace(/^#/, "").toLowerCase();
	if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/.test(raw)) {
		throw new Error(`expected #rgb / #rrggbb / #rrggbbaa, got ${hex}`);
	}
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((c) => c + c)
					.join("")
			: raw.slice(0, 6);
	return {
		r: Number.parseInt(full.slice(0, 2), 16),
		g: Number.parseInt(full.slice(2, 4), 16),
		b: Number.parseInt(full.slice(4, 6), 16),
	};
}

function ratio(fg: string, bg: string): number {
	return contrastRatio(parseHex(fg), parseHex(bg));
}

function readCss(): string {
	return readFileSync(CSS_PATH, "utf8");
}

function readHexVars(body: string): Partial<ThemeTokens> {
	const vars: Partial<ThemeTokens> = {};
	for (const line of body.split(";")) {
		const m = /--([a-z-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*$/.exec(line.trim());
		if (!m) continue;
		const [, name, hex] = m;
		const value = hex.toLowerCase();
		switch (name) {
			case "background":
				vars.background = value;
				break;
			case "foreground":
				vars.foreground = value;
				break;
			case "card":
				vars.card = value;
				break;
			case "muted-foreground":
				vars.mutedForeground = value;
				break;
			case "anime":
				vars.anime = value;
				break;
			case "anime-foreground":
				vars.animeForeground = value;
				break;
			case "manga":
				vars.manga = value;
				break;
			case "manga-foreground":
				vars.mangaForeground = value;
				break;
		}
	}
	return vars;
}

/**
 * Pulls light/dark token bags per palette from `app.css`.
 * OLED overrides are parsed separately — they only retune surfaces; inks/text stay on dark.
 */
export function parsePaletteTokens(css: string): Record<PaletteId, Record<ThemeBase, ThemeTokens>> {
	const out = Object.fromEntries(PALETTES.map((id) => [id, {} as Partial<Record<ThemeBase, ThemeTokens>>])) as Record<
		PaletteId,
		Partial<Record<ThemeBase, ThemeTokens>>
	>;

	const blockRe = /([^{}/]+)\{([^{}]+)\}/g;
	let match: RegExpExecArray | null;
	while ((match = blockRe.exec(css)) !== null) {
		const selector = match[1].replace(/\s+/g, " ").trim();
		const body = match[2];
		if (selector.includes(".oled")) continue;

		const paletteMatch = /\[data-palette=["']([^"']+)["']\]/.exec(selector);
		const isDark = /(^|[^\w-])\.dark([^\w-]|$)/.test(selector) || /\.dark\[/.test(selector) || /\]\.dark/.test(selector);
		// Bare `.dark { … }` is the default Shu dark base.
		const paletteId = (paletteMatch?.[1] ?? (selector === ".dark" || selector.startsWith(".dark,") ? "shu" : null)) as PaletteId | null;
		if (!paletteId || !(PALETTES as ReadonlyArray<string>).includes(paletteId)) continue;

		const vars = readHexVars(body);
		const base: ThemeBase = isDark ? "dark" : "light";
		const prev = out[paletteId][base] ?? ({} as ThemeTokens);
		out[paletteId][base] = { ...prev, ...vars } as ThemeTokens;
	}

	for (const id of PALETTES) {
		for (const base of ["light", "dark"] as const) {
			const bag = out[id][base];
			if (!bag) throw new Error(`missing ${base} tokens for palette "${id}" in ${CSS_PATH}`);
			for (const key of REQUIRED) {
				if (!bag[key]) throw new Error(`missing --${key} for ${id}/${base} in ${CSS_PATH}`);
			}
		}
	}

	return out as Record<PaletteId, Record<ThemeBase, ThemeTokens>>;
}

/** F69 OLED surface overrides (`.dark.oled[data-palette=…]`). Text / inks inherit dark. */
export function parseOledOverrides(css: string): Record<PaletteId, Pick<ThemeTokens, "background" | "card">> {
	const out = {} as Partial<Record<PaletteId, Pick<ThemeTokens, "background" | "card">>>;
	const blockRe = /([^{}/]+)\{([^{}]+)\}/g;
	let match: RegExpExecArray | null;
	while ((match = blockRe.exec(css)) !== null) {
		const selector = match[1].replace(/\s+/g, " ").trim();
		if (!selector.includes(".oled")) continue;
		const paletteMatch = /\[data-palette=["']([^"']+)["']\]/.exec(selector);
		const paletteId = paletteMatch?.[1] as PaletteId | undefined;
		if (!paletteId || !(PALETTES as ReadonlyArray<string>).includes(paletteId)) continue;
		const vars = readHexVars(match[2]);
		if (!vars.background || !vars.card) {
			throw new Error(`OLED ${paletteId} needs --background and --card hex in ${CSS_PATH}`);
		}
		out[paletteId] = { background: vars.background, card: vars.card };
	}
	for (const id of PALETTES) {
		if (!out[id]) throw new Error(`missing OLED tokens for palette "${id}" in ${CSS_PATH}`);
	}
	return out as Record<PaletteId, Pick<ThemeTokens, "background" | "card">>;
}

function checkPair(failures: Array<Failure>, palette: PaletteId, base: Base, mode: Mode, pair: string, fg: string, bg: string, needed: number): void {
	const value = ratio(fg, bg);
	if (value + 1e-9 < needed) {
		failures.push({ palette, base, mode, pair, ratio: value, needed, fg, bg });
	}
}

function checkTheme(failures: Array<Failure>, palette: PaletteId, base: Base, mode: Mode, t: ThemeTokens): void {
	const ink = mode === "anime" ? t.anime : t.manga;
	const inkFg = mode === "anime" ? t.animeForeground : t.mangaForeground;
	checkPair(failures, palette, base, mode, "foreground / background", t.foreground, t.background, 7);
	checkPair(failures, palette, base, mode, "muted / background", t.mutedForeground, t.background, 4.5);
	checkPair(failures, palette, base, mode, "muted / card", t.mutedForeground, t.card, 4.5);
	checkPair(failures, palette, base, mode, `${mode} ink / background`, ink, t.background, 4.5);
	checkPair(failures, palette, base, mode, `${mode}-fg / ${mode}`, inkFg, ink, 4.5);
}

export function checkAll(tokens: Record<PaletteId, Record<ThemeBase, ThemeTokens>>): Array<Failure> {
	const failures: Array<Failure> = [];
	for (const palette of PALETTES) {
		for (const base of ["light", "dark"] as const) {
			const t = tokens[palette][base];
			for (const mode of ["anime", "manga"] as const) checkTheme(failures, palette, base, mode, t);
		}
	}
	return failures;
}

/** OLED: same AA pairs on dark text/inks over OLED background + card. */
export function checkOled(
	tokens: Record<PaletteId, Record<ThemeBase, ThemeTokens>>,
	oled: Record<PaletteId, Pick<ThemeTokens, "background" | "card">>,
): Array<Failure> {
	const failures: Array<Failure> = [];
	for (const palette of PALETTES) {
		const t: ThemeTokens = { ...tokens[palette].dark, ...oled[palette] };
		for (const mode of ["anime", "manga"] as const) checkTheme(failures, palette, "oled", mode, t);
	}
	return failures;
}

function selfTest(): void {
	const white = parseHex("#ffffff");
	const black = parseHex("#000000");
	const wb = contrastRatio(white, black);
	if (wb < 20.9 || wb > 21.1) throw new Error(`self-test: white/black should be ~21, got ${wb}`);
	const short = parseHex("#fff");
	if (short.r !== 255 || short.g !== 255 || short.b !== 255) throw new Error("self-test: #fff parse failed");
}

function main(): void {
	selfTest();
	const css = readCss();
	const tokens = parsePaletteTokens(css);
	const oled = parseOledOverrides(css);
	const failures = [...checkAll(tokens), ...checkOled(tokens, oled)];
	const total = PALETTES.length * 2 * 2 + PALETTES.length * 2;

	if (failures.length === 0) {
		console.log(`check-contrast: ${String(total)} combinations OK (AA) — ${String(PALETTES.length * 4)} base + ${String(PALETTES.length * 2)} OLED`);
		process.exit(0);
	}

	console.error(`check-contrast: ${String(failures.length)} failure(s) across ${String(total)} combinations\n`);
	for (const fail of failures) {
		console.error(
			`  ${fail.palette}/${fail.base}/${fail.mode}  ${fail.pair}  ${fail.ratio.toFixed(2)}:1  (need ≥ ${String(fail.needed)}:1)  ${fail.fg} on ${fail.bg}`,
		);
	}
	process.exit(1);
}

const isDirectRun = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
