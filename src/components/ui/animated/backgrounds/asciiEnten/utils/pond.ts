import {
	KIND_STEP,
	K_CATTAIL,
	K_CAUSTIC,
	K_CENTER,
	K_LILY,
	K_MOSS,
	K_PETAL,
	K_REED,
	K_RIPPLE,
	K_ROCK,
	K_SEAWEED,
	PETAL_LAVENDER,
	PETAL_PINK,
	PETAL_WHITE,
	PETAL_YELLOW,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/decorConsts.ts";
import { clamp, mulberry32, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { DecorConfig, Lantern, Lily, Petal, Pond, Reed, Ring, Ripple, Rock } from "@/components/ui/animated/backgrounds/asciiEnten/utils/pondTypes.ts";
import type { DecorationVariant, PondDecorations, SafeArea } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

export const DECOR_LEVEL = { none: 0, small: 1, medium: 2, full: 3 } as const;

export function resolveDecor(d: boolean | DecorationVariant | PondDecorations | undefined): DecorConfig {
	const level = typeof d === "string" ? (DECOR_LEVEL[d] ?? 0) : typeof d === "object" ? DECOR_LEVEL[d.level ?? "small"] : d ? 1 : 0;
	const o: PondDecorations = typeof d === "object" ? d : {};
	const pick = (k: keyof Omit<PondDecorations, "level">) => level > 0 && (o[k] ?? true);
	return {
		level,
		lilies: pick("lilies"),
		flowers: pick("flowers"),
		reeds: pick("reeds"),
		rocks: pick("rocks"),
		bubbles: pick("bubbles"),
		ripples: pick("ripples"),
		seaweed: pick("seaweed"),
		petals: pick("petals"),
		dragonflies: pick("dragonflies"),
		extras: pick("extras"),
	};
}

/** Lay out pond decorations around the edges, keeping the safe area clear. */
export function layoutPond(seed: number, w: number, h: number, safe: SafeArea, cfg: DecorConfig, ring: Ring | null = null): Pond {
	const rand = mulberry32(seed * 31 + 101);
	const lvl = cfg.level;
	const sx0 = safe.x * w;
	const sy0 = safe.y * h;
	const sx1 = (safe.x + safe.w) * w;
	const sy1 = (safe.y + safe.h) * h;
	// distance (px, approx.) from the Enten orbit
	const ringGap = (x: number, y: number) => {
		if (!ring) return Infinity;
		const k = Math.hypot((x - ring.cx) / ring.rx, (y - ring.cy) / ring.ry);
		return Math.abs(k - 1) * Math.min(ring.rx, ring.ry);
	};
	let lantern: Lantern | null = null;
	const blocked = (x: number, y: number, r: number) =>
		((x - (sx0 + sx1) / 2) / ((sx1 - sx0) / 2 + r)) ** 4 + ((y - (sy0 + sy1) / 2) / ((sy1 - sy0) / 2 + r)) ** 4 < 1 || // overlay (rounded, so no rectangular hole)
		(Math.abs(x - w / 2) < 120 + r && y - r < 64) || // top pill
		ringGap(x, y) < r + (ring?.pad ?? 0) || // Enten orbit
		(lantern !== null && Math.hypot(x - lantern.x, y - lantern.y) < r + 62); // the lantern's spot
	if (cfg.extras && lvl >= 3) {
		// a stone lantern on the bank, in the first free corner (placed first so nothing covers it)
		for (const [x, y] of [
			[72, 150],
			[w - 78, 150],
			[72, h * 0.52],
			[w - 78, h * 0.32],
		] as const) {
			if (blocked(x, y, 55)) continue;
			lantern = { x, y, s: 1 };
			break;
		}
	}
	const lilies: Array<Lily> = [];
	const reeds: Array<Reed> = [];
	const rocks: Array<Rock> = [];
	const seaweed: Array<Reed> = [];
	const moss: Array<Rock> = [];
	const sources: Array<[number, number]> = [];
	const area = (w * h) / 1e6;
	// per level: lily clusters per Mpx, min, max, spacing, pads base, pads range, flower chance (first pad, others)
	const LILY = [
		[0, 0, 0, 0, 0, 0, 0, 0],
		[4.5, 3, 7, 260, 1, 3, 0.75, 0.3],
		[6.5, 4, 9, 215, 2, 2, 0.85, 0.45],
		[8.5, 6, 12, 185, 2, 3, 0.9, 0.55],
	][lvl];

	if (cfg.lilies) {
		const clusters = clamp(Math.round(area * LILY[0]), LILY[1], LILY[2]);
		const centers: Array<[number, number]> = [];
		for (let c = 0; c < clusters; c++) {
			for (let tries = 0; tries < 60; tries++) {
				const x = w * (0.04 + rand() * 0.92);
				const y = h * (0.06 + rand() * 0.88);
				if (blocked(x, y, 70)) continue;
				if (centers.some(([cx, cy]) => Math.hypot(cx - x, cy - y) < LILY[3])) continue;
				centers.push([x, y]);
				const pads = LILY[4] + Math.floor(rand() * LILY[5]);
				for (let p = 0; p < pads; p++) {
					// full ponds mix in smaller pads, so there's still open water between them
					const r = lvl >= 3 ? 22 + rand() * 32 : 30 + rand() * 30;
					const a = rand() * Math.PI * 2;
					const d = p === 0 ? 0 : 55 + rand() * 30;
					const px = x + Math.cos(a) * d;
					const py = y + Math.sin(a) * d;
					if (blocked(px, py, r)) continue;
					let flower: Lily["flower"] = null;
					if (cfg.flowers && (p === 0 ? rand() < LILY[6] : rand() < LILY[7])) {
						const fr = r * (0.85 + rand() * 0.25);
						const pc = rand();
						const color =
							lvl === 1
								? pc < 0.3
									? PETAL_WHITE
									: PETAL_PINK
								: lvl === 2
									? pc < 0.3
										? PETAL_WHITE
										: pc < 0.45
											? PETAL_LAVENDER
											: PETAL_PINK
									: pc < 0.25
										? PETAL_WHITE
										: pc < 0.45
											? PETAL_LAVENDER
											: pc < 0.6
												? PETAL_YELLOW
												: PETAL_PINK;
						const dx = (rand() - 0.5) * r * 0.5;
						const dy = (rand() - 0.5) * r * 0.5;
						const rot = rand() * Math.PI;
						const bloom = lvl > 1 && rand() < 0.5 ? rand() * 10 : -1;
						flower = { r: fr, color, dx, dy, rot, bloom };
					}
					lilies.push({ x: px, y: py, r, rot: rand() * Math.PI * 2, phase: rand() * 10, flower });
				}
				break;
			}
		}
	}
	if (cfg.reeds) {
		// clumps rising from the bottom edge and the lower side edges
		const spots: Array<[number, number, number]> = [
			[w * (0.04 + rand() * 0.1), h + 8, -Math.PI / 2 + 0.25],
			[w * (0.86 + rand() * 0.1), h + 8, -Math.PI / 2 - 0.25],
			[-8, h * (0.62 + rand() * 0.2), -1.0],
			[w + 8, h * (0.72 + rand() * 0.15), -Math.PI + 1.0],
		];
		if (w > 900) spots.push([w * (0.3 + rand() * 0.1), h + 8, -Math.PI / 2 + 0.1]);
		if (lvl >= 2) {
			spots.push([-8, h * (0.28 + rand() * 0.12), -0.35], [w + 8, h * (0.4 + rand() * 0.12), -Math.PI + 0.35]);
		}
		if (lvl >= 3) {
			// the banks are lined with reeds and cattails, top corners too
			spots.push(
				[w * (0.17 + rand() * 0.05), h + 8, -Math.PI / 2 + 0.2],
				[w * (0.62 + rand() * 0.06), h + 8, -Math.PI / 2 - 0.15],
				[w * (0.74 + rand() * 0.04), h + 8, -Math.PI / 2 - 0.2],
				[-8, h * (0.45 + rand() * 0.1), -0.6],
				[w + 8, h * (0.56 + rand() * 0.1), -Math.PI + 0.6],
				[w * (0.03 + rand() * 0.06), -8, Math.PI / 2 - 0.35],
				[w * (0.91 + rand() * 0.06), -8, Math.PI / 2 + 0.35],
			);
		}
		for (const [bx, by, dir] of spots) {
			const n = lvl >= 3 ? 7 + Math.floor(rand() * 6) : lvl === 2 ? 6 + Math.floor(rand() * 5) : 5 + Math.floor(rand() * 5);
			for (let i = 0; i < n; i++) {
				const reed = {
					x: bx + (rand() - 0.5) * 70,
					y: by + (rand() - 0.5) * 30,
					len: 70 + rand() * (lvl >= 3 ? 140 : 110),
					lean: dir + (rand() - 0.5) * 0.5,
					phase: rand() * 10,
					cattail: rand() < (lvl >= 3 ? 0.45 : 0.3),
				};
				// keep reed tips out of the overlay and the Enten orbit
				const tip = () => [reed.x + Math.cos(reed.lean) * reed.len, reed.y + Math.sin(reed.lean) * reed.len] as const;
				while (reed.len > 40 && (ringGap(...tip()) < (ring?.pad ?? 0) || (lvl > 1 && blocked(...tip(), 10)))) reed.len *= 0.85;
				reeds.push(reed);
			}
			sources.push([bx + Math.cos(dir) * 40, by + Math.sin(dir) * 40]);
		}
	}
	if (cfg.rocks) {
		const clusters =
			lvl >= 3 ? clamp(Math.round(area * 5), 4, 8) : lvl === 2 ? clamp(Math.round(area * 4), 3, 6) : clamp(Math.round(area * 3), 2, 5);
		for (let c = 0; c < clusters; c++) {
			for (let tries = 0; tries < 40; tries++) {
				// hug the edges
				const edge = Math.floor(rand() * 4);
				const x = edge === 0 ? 20 + rand() * 60 : edge === 1 ? w - 20 - rand() * 60 : w * (0.05 + rand() * 0.9);
				const y = edge === 2 ? h - 20 - rand() * 50 : edge === 3 ? 70 + rand() * 60 : h * (0.1 + rand() * 0.85);
				if (blocked(x, y, 50)) continue;
				const n = lvl >= 3 ? 5 + Math.floor(rand() * 6) : 3 + Math.floor(rand() * 5);
				const big = lvl >= 3 ? 30 : 18;
				for (let i = 0; i < n; i++) {
					const rx = 8 + rand() * big;
					rocks.push({
						x: x + (rand() - 0.5) * 90,
						y: y + (rand() - 0.5) * 60,
						rx,
						ry: rx * (0.6 + rand() * 0.35),
						rot: rand() * Math.PI,
						shade: 0.26 + rand() * 0.14,
					});
				}
				if (lvl >= 3 && cfg.extras) {
					// moss creeping over the stones
					const m = 3 + Math.floor(rand() * 4);
					for (let i = 0; i < m; i++) {
						const rx = 9 + rand() * 16;
						moss.push({
							x: x + (rand() - 0.5) * 100,
							y: y + (rand() - 0.5) * 70,
							rx,
							ry: rx * (0.5 + rand() * 0.4),
							rot: rand() * Math.PI,
							shade: 0.3 + rand() * 0.14,
						});
					}
				}
				sources.push([x, y]);
				break;
			}
		}
		if (lvl >= 2) {
			// loose pebbles scattered over the floor
			const n = lvl >= 3 ? 36 : 18;
			for (let i = 0; i < n * 3 && n > 0; i++) {
				const x = w * (0.02 + rand() * 0.96);
				const y = h * (0.04 + rand() * 0.92);
				if (blocked(x, y, 12)) continue;
				const rx = 4 + rand() * 5;
				rocks.push({ x, y, rx, ry: rx * (0.6 + rand() * 0.3), rot: rand() * Math.PI, shade: 0.22 + rand() * 0.12 });
				if (rocks.length > 400) break;
			}
		}
	}
	if (cfg.seaweed && lvl >= 2) {
		const clumps = lvl >= 3 ? 6 : 3;
		for (let c = 0; c < clumps; c++) {
			for (let tries = 0; tries < 40; tries++) {
				const x = w * (0.03 + rand() * 0.94);
				const y = h * (0.05 + rand() * 0.9);
				if (blocked(x, y, 90)) continue;
				const base = rand() * Math.PI * 2;
				const n = lvl >= 3 ? 4 + Math.floor(rand() * 4) : 3 + Math.floor(rand() * 3);
				for (let i = 0; i < n; i++)
					seaweed.push({
						x: x + (rand() - 0.5) * 24,
						y: y + (rand() - 0.5) * 24,
						len: (lvl >= 3 ? 60 : 50) + rand() * (lvl >= 3 ? 80 : 60),
						lean: base + (rand() - 0.5) * 1.3,
						phase: rand() * 10,
						cattail: false,
					});
				sources.push([x, y]);
				break;
			}
		}
	}
	return { level: lvl, lilies, reeds, rocks, seaweed, moss, lantern, caustics: cfg.extras && lvl >= 3, sources };
}

export const decoFill = (shade: number, kind: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${kind * KIND_STEP},${flag})`;

/** red channel of a strand segment encodes its direction: 0 |, 1 /, 2 \, 3 ~ */
export const strandCode = (x0: number, y0: number, x1: number, y1: number) => {
	const deg = ((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 360) % 180;
	return deg > 70 && deg < 110 ? 0 : deg >= 110 && deg < 155 ? 1 : deg > 25 && deg <= 70 ? 2 : 3;
};

export function drawStrands(ctx: CanvasRenderingContext2D, list: Array<Reed>, kind: number, t: number, sway: number, freq: number, width: number) {
	for (const r of list) {
		const segs = 6;
		let x = r.x;
		let y = r.y;
		let a = r.lean;
		const step = r.len / segs;
		for (let k = 0; k < segs; k++) {
			a += Math.sin(t * freq + r.phase + k * (kind === K_SEAWEED ? 0.9 : 0.45)) * sway * (k / segs + 0.3);
			const nx = x + Math.cos(a) * step;
			const ny = y + Math.sin(a) * step;
			ctx.strokeStyle = `rgb(${strandCode(x, y, nx, ny) * 50 + 10},${kind * KIND_STEP},0)`;
			ctx.lineWidth = width - k * width * 0.1;
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(nx, ny);
			ctx.stroke();
			x = nx;
			y = ny;
		}
		if (r.cattail) {
			ctx.fillStyle = decoFill(0.55, K_CATTAIL);
			ctx.beginPath();
			ctx.ellipse(x - Math.cos(a) * 10, y - Math.sin(a) * 10, 14, 6, a, 0, Math.PI * 2);
			ctx.fill();
		}
	}
}

/** Pond floor: caustics, seaweed, rocks, moss and ripples (all under the fish). */
export function drawUnder(ctx: CanvasRenderingContext2D, pond: Pond, ripples: Array<Ripple>, t: number, w: number, h: number) {
	ctx.lineCap = "round";
	if (pond.caustics) {
		// drifting light lines (softened under the overlay by the renderer's feather, not clipped)
		ctx.save();
		ctx.lineWidth = 3;
		ctx.strokeStyle = decoFill(0.6, K_CAUSTIC);
		for (let k = 0; k < 9; k++) {
			ctx.beginPath();
			const y0 = ((k + 0.5) / 9) * h + Math.sin(t * 0.13 + k) * 30;
			for (let x = -20; x <= w + 20; x += 24) {
				const y = y0 + Math.sin(x * 0.011 + t * 0.4 + k * 1.7) * 26 + Math.sin(x * 0.027 - t * 0.31 + k) * 10;
				if (x === -20) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
			ctx.stroke();
		}
		ctx.restore();
	}
	if (pond.seaweed.length) drawStrands(ctx, pond.seaweed, K_SEAWEED, t, 0.11, 1.15, 5);
	for (const r of pond.rocks) {
		// a darker underside, the stone, then its lit top
		ctx.fillStyle = decoFill(Math.max(0.08, r.shade - 0.1), K_ROCK);
		ctx.beginPath();
		ctx.ellipse(r.x + r.rx * 0.08, r.y + r.ry * 0.14, r.rx, r.ry, r.rot, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = decoFill(r.shade, K_ROCK);
		ctx.beginPath();
		ctx.ellipse(r.x, r.y, r.rx, r.ry, r.rot, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = decoFill(r.shade + 0.16, K_ROCK);
		ctx.beginPath();
		ctx.ellipse(r.x - r.rx * 0.2, r.y - r.ry * 0.25, r.rx * 0.5, r.ry * 0.45, r.rot, 0, Math.PI * 2);
		ctx.fill();
	}
	for (const m of pond.moss) {
		ctx.fillStyle = decoFill(m.shade, K_MOSS);
		ctx.beginPath();
		ctx.ellipse(m.x, m.y, m.rx, m.ry, m.rot, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.lineWidth = 7;
	for (const rp of ripples) {
		const k = rp.age / 3.2;
		ctx.strokeStyle = decoFill(1 - k, K_RIPPLE);
		ctx.globalAlpha = (1 - k) * 0.9;
		ctx.beginPath();
		ctx.ellipse(rp.x, rp.y, rp.r0 + k * 80, (rp.r0 + k * 80) * 0.82, 0, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
}

/**
 * The slow surface swell (−2..2) at a point, from the same two waves the water shimmer uses
 * (cells are 9×14 px), so swaying pads move in step with the drifting shimmer.
 */
export function swell(x: number, y: number, t: number, mul: number) {
	return Math.sin((x / 9) * 0.23 + t * 0.55 * mul) + Math.sin((y / 14) * 0.37 - t * 0.42 * mul);
}

/** Above the fish: reeds, lily pads, flowers, drifting petals, the lantern. `sway` = px of swell on the pads. */
export function drawOver(ctx: CanvasRenderingContext2D, pond: Pond, t: number, petals: Array<Petal>, sway = 0, swayMul = 1) {
	// reeds: segmented stems; red channel carries the stroke direction for the glyph
	ctx.lineCap = "round";
	drawStrands(ctx, pond.reeds, K_REED, t, 0.05, 0.9, 6);
	for (const l of pond.lilies) {
		const bob = Math.sin(t * 0.35 + l.phase);
		const sw = sway ? swell(l.x, l.y, t, swayMul) * 0.5 : 0;
		const x = l.x + bob * 2.5 + sw * sway;
		const y = l.y + Math.cos(t * 0.27 + l.phase) * 2 + sw * sway * 0.6;
		const rot = l.rot + bob * 0.12 + sw * 0.03 * sway;
		// pad with a notch: a dark rim, the body, a lighter heart, a few veins and a highlight
		ctx.fillStyle = decoFill(0.36, K_LILY);
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.arc(x, y, l.r, rot + 0.3, rot + Math.PI * 2 - 0.3);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = decoFill(0.54, K_LILY);
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.arc(x, y, l.r * 0.84, rot + 0.42, rot + Math.PI * 2 - 0.42);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = decoFill(0.64, K_LILY);
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.arc(x, y, l.r * 0.52, rot + 0.6, rot + Math.PI * 2 - 0.6);
		ctx.closePath();
		ctx.fill();
		ctx.strokeStyle = decoFill(0.44, K_LILY);
		ctx.lineWidth = Math.max(2, l.r * 0.07);
		ctx.beginPath();
		for (let v = 1; v < 6; v++) {
			const a = rot + (v / 6) * Math.PI * 2;
			ctx.moveTo(x + Math.cos(a) * l.r * 0.18, y + Math.sin(a) * l.r * 0.18);
			ctx.lineTo(x + Math.cos(a) * l.r * 0.8, y + Math.sin(a) * l.r * 0.8);
		}
		ctx.stroke();
		ctx.fillStyle = decoFill(0.74, K_LILY);
		ctx.beginPath();
		ctx.ellipse(x - l.r * 0.28, y - l.r * 0.3, l.r * 0.22, l.r * 0.14, rot, 0, Math.PI * 2);
		ctx.fill();
		const f = l.flower;
		if (f) {
			const fx = x + f.dx;
			const fy = y + f.dy;
			// blooming flowers open and close over about a minute
			const open = f.bloom < 0 ? 1 : 0.3 + 0.7 * smoothstep(-0.7, 0.7, Math.sin(t * 0.1 + f.bloom));
			const petalRing = (n: number, dist: number, len: number, wid: number, off: number, shade: number) => {
				ctx.fillStyle = decoFill(shade, K_PETAL, f.color);
				for (let i = 0; i < n; i++) {
					const a = f.rot + off + (i / n) * Math.PI * 2 + Math.sin(t * 0.5 + l.phase) * 0.04;
					ctx.beginPath();
					ctx.ellipse(fx + Math.cos(a) * dist, fy + Math.sin(a) * dist, len, wid, a, 0, Math.PI * 2);
					ctx.fill();
				}
			};
			// a dark ring of shade under the flower, so it stands off its pad
			ctx.fillStyle = decoFill(0.2, K_LILY);
			ctx.beginPath();
			ctx.arc(fx, fy + 2, f.r * (open > 0.45 ? 1.15 * open + 0.1 : 0.9), 0, Math.PI * 2);
			ctx.fill();
			if (open > 0.45) petalRing(8, f.r * 0.62 * open, f.r * 0.55 * open, f.r * 0.3, 0, 0.66);
			petalRing(6, f.r * 0.36 * Math.max(0.45, open), f.r * 0.42 * Math.max(0.6, open), f.r * 0.26, 0.4, 0.92);
			ctx.fillStyle = decoFill(0.95, K_CENTER);
			ctx.beginPath();
			ctx.arc(fx, fy, f.r * 0.2 * Math.max(0.6, open), 0, Math.PI * 2);
			ctx.fill();
		}
	}
	for (const p of petals) {
		const k = p.age / p.life;
		ctx.fillStyle = decoFill(0.85 * Math.min(1, (1 - k) * 4), K_PETAL, p.color);
		ctx.beginPath();
		ctx.ellipse(p.x, p.y, 9, 5.5, p.rot, 0, Math.PI * 2);
		ctx.fill();
	}
	const ln = pond.lantern;
	if (ln) {
		// stone lantern (tōrō), seen from the side: plinth, post, firebox with a lit window, curved roof, finial
		const { x, y } = ln;
		const stone = (shade: number) => (ctx.fillStyle = decoFill(shade, K_ROCK));
		stone(0.4);
		ctx.fillRect(x - 32, y + 34, 64, 14);
		stone(0.5);
		ctx.fillRect(x - 10, y + 4, 20, 32);
		stone(0.58);
		ctx.fillRect(x - 26, y - 10, 52, 16);
		ctx.fillRect(x - 24, y - 26, 48, 18);
		ctx.fillStyle = decoFill(0.75 + 0.2 * Math.sin(t * 2.3) * Math.sin(t * 3.7), K_CENTER);
		ctx.fillRect(x - 11, y - 24, 22, 14);
		stone(0.66);
		ctx.beginPath();
		ctx.moveTo(x - 44, y - 26);
		ctx.quadraticCurveTo(x - 20, y - 34, x - 6, y - 50);
		ctx.lineTo(x + 6, y - 50);
		ctx.quadraticCurveTo(x + 20, y - 34, x + 44, y - 26);
		ctx.closePath();
		ctx.fill();
		ctx.beginPath();
		ctx.arc(x, y - 55, 7, 0, Math.PI * 2);
		ctx.fill();
	}
}
