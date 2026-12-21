/**
 * Deterministic city skyline plus per-window occupancy driven by the local hour.
 * Window fades stay under 300ms. Targets are recomputed when the hour changes
 * (the layer re-checks the clock every minute).
 */

export type CityWindow = {
	x: number;
	y: number;
	w: number;
	h: number;
	/** Occupancy threshold 0–1. Lower values turn on first at dusk. */
	threshold: number;
	/** 0 = cool, 1 = warm. */
	warm: number;
	/** Current display level 0–1, eased toward the target. */
	lit: number;
	/** Rare night flicker phase. */
	phase: number;
};

export type CityBuilding = {
	x: number;
	y: number;
	w: number;
	h: number;
	tower: number;
};

export type CitySkyline = {
	buildings: Array<CityBuilding>;
	windows: Array<CityWindow>;
	base: number;
	w: number;
	h: number;
};

export type LightTone = "warm" | "cool" | "mixed";

const FADE_SEC = 0.26;

/**
 * Fraction of windows that should be on at a decimal hour (0–24).
 *
 * Day is nearly dark. Dusk (17:30–19:00) fills in gradually. Night holds most
 * lights. After midnight they thin out; a few early risers appear around 5–6am.
 */
export function occupancyAt(hour: number): number {
	const h = ((hour % 24) + 24) % 24;
	if (h >= 6.75 && h < 17.0) return 0.03;
	if (h >= 17.0 && h < 17.5) return lerp(0.03, 0.14, (h - 17.0) / 0.5);
	if (h >= 17.5 && h < 19.0) return lerp(0.14, 0.88, (h - 17.5) / 1.5);
	if (h >= 19.0 && h < 23.5) return lerp(0.88, 0.78, (h - 19.0) / 4.5);
	if (h >= 23.5) return lerp(0.78, 0.55, (h - 23.5) / 0.5);
	if (h < 5.0) return lerp(0.55, 0.07, h / 5.0);
	if (h < 6.0) return lerp(0.07, 0.18, h - 5.0);
	return lerp(0.18, 0.03, (h - 6.0) / 0.75);
}

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * (t < 0 ? 0 : Math.min(t, 1));
}

function mulberry(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s += 0x6d2b79f5;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Build a skyline that matches the previous silhouette, plus a stable window grid. */
export function createSkyline(w: number, h: number, seed = 1): CitySkyline {
	const rng = mulberry(0x51ed + seed);
	const base = h * 0.72;
	const buildings: Array<CityBuilding> = [];
	const windows: Array<CityWindow> = [];
	let x = -8;
	let i = 0;
	while (x < w + 20) {
		const bw = 10 + ((i * 17) % 18);
		const bh = 18 + ((i * 29) % 46);
		const tower = i % 4 === 0 ? 10 + (i % 3) * 6 : 0;
		buildings.push({ x, y: base - bh, w: bw, h: bh, tower });
		const cols = bw >= 16 ? 3 : bw >= 11 ? 2 : 1;
		const rows = Math.max(2, Math.floor((bh - 4) / 5));
		const padX = 1.6;
		const padY = 2;
		const cellW = (bw - padX * 2) / cols;
		const cellH = (bh - padY * 2) / rows;
		for (let r = 0; r < rows; r++) {
			for (let c = 0; c < cols; c++) {
				const ww = Math.max(1.1, cellW * 0.55);
				const wh = Math.max(1.3, cellH * 0.5);
				windows.push({
					x: x + padX + c * cellW + (cellW - ww) * 0.5,
					y: base - bh + padY + r * cellH + (cellH - wh) * 0.35,
					w: ww,
					h: wh,
					threshold: 0.04 + rng() * 0.9,
					warm: rng(),
					lit: 0,
					phase: rng() * Math.PI * 2,
				});
			}
		}
		x += bw + 3;
		i++;
	}
	return { buildings, windows, base, w, h };
}

export function resizeSkyline(skyline: CitySkyline, w: number, h: number, seed = 1): CitySkyline {
	if (Math.abs(skyline.w - w) < 0.5 && Math.abs(skyline.h - h) < 0.5) return skyline;
	const next = createSkyline(w, h, seed);
	// Preserve current lit levels by nearest-threshold match so a resize doesn't flash.
	for (const win of next.windows) {
		const prev = skyline.windows.find((p) => Math.abs(p.threshold - win.threshold) < 0.02);
		if (prev) win.lit = prev.lit;
	}
	return next;
}

/** `ink` must be a six-digit hex colour; the street fades to its transparent form. */
export function drawCitySilhouette(ctx: CanvasRenderingContext2D, skyline: CitySkyline, ink: string, alpha: number): void {
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.fillStyle = ink;
	for (const b of skyline.buildings) {
		ctx.fillRect(b.x, b.y, b.w, b.h);
		if (b.tower > 0) {
			ctx.fillRect(b.x + b.w * 0.35, b.y - b.tower, Math.max(2, b.w * 0.18), b.tower);
		}
	}
	// Wet street: full tone at the foot of the buildings, gone before the footer
	const street = ctx.createLinearGradient(0, skyline.base, 0, skyline.h * 0.9);
	street.addColorStop(0, ink);
	street.addColorStop(1, `${ink}00`);
	ctx.fillStyle = street;
	ctx.fillRect(0, skyline.base, skyline.w, skyline.h - skyline.base);
	ctx.restore();
}

const WARM = ["#ffd089", "#ffc070", "#ffe2a8"];
const COOL = ["#c8d8ff", "#b8e8f0", "#d0e4ff"];

function colorFor(win: CityWindow, tone: LightTone): string {
	if (tone === "warm") return WARM[Math.floor(win.phase) % WARM.length] ?? WARM[0];
	if (tone === "cool") return COOL[Math.floor(win.phase) % COOL.length] ?? COOL[0];
	return win.warm > 0.45 ? (WARM[Math.floor(win.warm * 3) % WARM.length] ?? WARM[0]) : (COOL[Math.floor(win.phase) % COOL.length] ?? COOL[0]);
}

/**
 * Ease each window toward its occupancy target. `dt` is seconds.
 * Night flicker is rare and only applied when the window is otherwise on.
 */
export function stepWindows(skyline: CitySkyline, hour: number, dt: number, t: number, reduced: boolean): void {
	const occ = occupancyAt(hour);
	const night = hour >= 19 || hour < 5;
	const k = reduced ? 1 : Math.min(1, dt / FADE_SEC);
	for (const win of skyline.windows) {
		let target = win.threshold < occ ? 1 : 0;
		if (night && target === 1 && !reduced) {
			// Occasional brief flicker off (~2% of windows at any moment).
			const flicker = Math.sin(t * 1.7 + win.phase * 6);
			if (flicker > 0.97) target = 0.15;
		}
		win.lit += (target - win.lit) * k;
		if (Math.abs(win.lit - target) < 0.01) win.lit = target;
	}
}

export function drawWindows(ctx: CanvasRenderingContext2D, skyline: CitySkyline, tone: LightTone, opts?: { reflect?: boolean; dark?: boolean }): void {
	const reflect = opts?.reflect !== false;
	for (const win of skyline.windows) {
		if (win.lit < 0.03) continue;
		ctx.globalAlpha = win.lit * (opts?.dark ? 0.95 : 0.7);
		ctx.fillStyle = colorFor(win, tone);
		ctx.fillRect(win.x, win.y, win.w, win.h);
		if (reflect) {
			const dy = skyline.base - (win.y + win.h);
			const ry = skyline.base + dy * 0.22;
			if (ry < skyline.h) {
				ctx.globalAlpha = win.lit * 0.16;
				ctx.fillRect(win.x, ry, win.w, win.h * 0.7);
			}
		}
	}
	ctx.globalAlpha = 1;
}

/** Decimal local hour, e.g. 17.5 for 17:30. */
export function localHour(now: Date = new Date()): number {
	return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}
