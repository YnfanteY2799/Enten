import { INK_FONT, hash2, mulberry32 } from "./math.ts";

export type PaperSpec = {
	w: number;
	h: number;
	ink: string;
	seed: number;
	dark: boolean;
	fieldGlyphs: string;
	/** 0–1 coverage of punctuation in the glyph field. */
	density: number;
	fieldAlpha: number;
};

/**
 * Pre-render washi fibers + a sparse sumi punctuation field.
 * The result is drawn once per frame (cheap) and only rebuilt on resize / scene / theme.
 * Inspired by asciiEnten's glyph tiles — not a copy of the koi pond.
 */
export function renderPaper(spec: PaperSpec): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	const dpr = 1;
	canvas.width = Math.max(1, Math.floor(spec.w * dpr));
	canvas.height = Math.max(1, Math.floor(spec.h * dpr));
	// Kept in memory like the canvas it is drawn on, which is read back every frame: a GPU one would be copied across each time.
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return canvas;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	paintWashi(ctx, spec);
	paintGlyphField(ctx, spec);
	return canvas;
}

function paintWashi(ctx: CanvasRenderingContext2D, spec: PaperSpec): void {
	const rng = mulberry32(spec.seed + 91);
	const fibers = Math.round((spec.w * spec.h) / 420);
	ctx.save();
	ctx.strokeStyle = spec.ink;
	ctx.lineCap = "round";
	for (let i = 0; i < fibers; i++) {
		const x = rng() * spec.w;
		const y = rng() * spec.h;
		const len = 6 + rng() * 22;
		const ang = (rng() - 0.5) * 0.7 + (rng() < 0.12 ? Math.PI / 2 : 0);
		ctx.globalAlpha = (spec.dark ? 0.035 : 0.05) * (0.4 + rng());
		ctx.lineWidth = rng() < 0.8 ? 0.6 : 1.1;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
		ctx.stroke();
	}
	// a few broader ink blooms, like a wet brush touching washi
	const blooms = 4 + Math.floor(rng() * 4);
	for (let i = 0; i < blooms; i++) {
		const x = rng() * spec.w;
		const y = rng() * spec.h;
		const r = 18 + rng() * 48;
		const g = ctx.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, spec.ink);
		g.addColorStop(1, "rgba(0,0,0,0)");
		ctx.globalAlpha = (spec.dark ? 0.04 : 0.055) * (0.5 + rng());
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
}

function paintGlyphField(ctx: CanvasRenderingContext2D, spec: PaperSpec): void {
	const cw = 10;
	const ch = 14;
	const cols = Math.ceil(spec.w / cw);
	const rows = Math.ceil(spec.h / ch);
	const glyphs = spec.fieldGlyphs.length ? spec.fieldGlyphs : "、。・";
	ctx.save();
	ctx.font = `11px ${INK_FONT}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillStyle = spec.ink;
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const n = hash2(x, y, spec.seed);
			if (n > spec.density) continue;
			const g = glyphs[Math.floor(hash2(x, y, spec.seed + 3) * glyphs.length)] ?? "・";
			ctx.globalAlpha = spec.fieldAlpha * (0.35 + n * 0.9);
			ctx.fillText(g, x * cw + cw * 0.5, y * ch + ch * 0.55);
		}
	}
	ctx.restore();
}
