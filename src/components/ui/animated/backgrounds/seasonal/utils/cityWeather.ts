import { drawMaple, drawPetal } from "../utils/sprites.ts";

import type { Hemisphere } from "../utils/types.ts";

/** Seasonal weather overlay used by the Tokyo family of city scenes. */
export type CityWeather = "spring" | "tsuyu" | "summer" | "autumn" | "winter";

export type WeatherProfile = {
	id: CityWeather;
	/** Rain / sleet / snow drop count, scaled by height. */
	rain: { min: number; max: number; vx: [number, number]; vy: [number, number]; a: [number, number]; s: [number, number] };
	petals: number;
	leaves: number;
	/** Flakes drawn as dots among the rain (winter). */
	sleet: boolean;
	lightning: boolean;
	tint: { light: string; dark: string };
};

export type WeatherParticle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	s: number;
	r: number;
	vr: number;
	a: number;
	kind: number;
	phase: number;
	z: number;
};

export type Splash = { x: number; y: number; r: number; a: number; life: number };

export type CityWeatherState = {
	weather: CityWeather;
	rain: Array<WeatherParticle>;
	extras: Array<WeatherParticle>;
	splashes: Array<Splash>;
	lightning: number;
	w: number;
	h: number;
	base: number;
};

const SPLASH_POOL = 18;

export const WEATHER_PROFILES: Record<CityWeather, WeatherProfile> = {
	spring: {
		id: "spring",
		rain: { min: 10, max: 16, vx: [-14, -6], vy: [70, 110], a: [0.16, 0.32], s: [5, 9] },
		petals: 6,
		leaves: 0,
		sleet: false,
		lightning: false,
		tint: { light: "rgba(220, 200, 210, 0.04)", dark: "rgba(40, 20, 30, 0.05)" },
	},
	tsuyu: {
		id: "tsuyu",
		rain: { min: 28, max: 40, vx: [-55, -28], vy: [150, 210], a: [0.2, 0.4], s: [8, 14] },
		petals: 0,
		leaves: 0,
		sleet: false,
		lightning: false,
		tint: { light: "rgba(180, 196, 210, 0.07)", dark: "rgba(8, 14, 22, 0.08)" },
	},
	summer: {
		id: "summer",
		rain: { min: 8, max: 14, vx: [-16, -6], vy: [60, 100], a: [0.12, 0.26], s: [4, 8] },
		petals: 0,
		leaves: 0,
		sleet: false,
		lightning: true,
		tint: { light: "rgba(230, 210, 170, 0.04)", dark: "rgba(30, 18, 8, 0.05)" },
	},
	autumn: {
		id: "autumn",
		rain: { min: 16, max: 24, vx: [-22, -10], vy: [90, 140], a: [0.18, 0.34], s: [6, 11] },
		petals: 0,
		leaves: 6,
		sleet: false,
		lightning: false,
		tint: { light: "rgba(210, 180, 150, 0.05)", dark: "rgba(28, 16, 8, 0.06)" },
	},
	winter: {
		id: "winter",
		rain: { min: 16, max: 26, vx: [-12, -4], vy: [40, 80], a: [0.2, 0.4], s: [2.5, 5] },
		petals: 0,
		leaves: 0,
		sleet: true,
		lightning: false,
		tint: { light: "rgba(210, 220, 230, 0.06)", dark: "rgba(10, 14, 22, 0.07)" },
	},
};

/**
 * Resolve city weather from a calendar date.
 * Tsuyu (plum rain) is early summer: 1 Jun – 15 Jul after hemisphere invert.
 */
export function cityWeatherForDate(date: Date, hemisphere: Hemisphere = "north"): CityWeather {
	let month = date.getMonth();
	const day = date.getDate();
	if (hemisphere === "south") month = (month + 6) % 12;
	if (month === 5 || (month === 6 && day <= 15)) return "tsuyu";
	if (month === 6 || month === 7) return "summer";
	if (month === 8 || month === 9 || month === 10) return "autumn";
	if (month === 11 || month === 0 || month === 1) return "winter";
	return "spring";
}

/** Representative date for screenshots and demos of a weather id. */
export function dateForWeather(weather: CityWeather, year = 2026): Date {
	switch (weather) {
		case "spring":
			return new Date(year, 3, 10);
		case "tsuyu":
			return new Date(year, 5, 20);
		case "summer":
			return new Date(year, 7, 8);
		case "autumn":
			return new Date(year, 9, 18);
		default:
			return new Date(year, 0, 20);
	}
}

function between(rng: () => number, a: number, b: number): number {
	return a + rng() * (b - a);
}

function makeRain(rng: () => number, w: number, h: number, profile: WeatherProfile): WeatherParticle {
	const { vx, vy, a, s } = profile.rain;
	return {
		x: rng() * w,
		y: rng() * h,
		vx: between(rng, vx[0], vx[1]),
		vy: between(rng, vy[0], vy[1]),
		s: between(rng, s[0], s[1]),
		r: 0,
		vr: 0,
		a: between(rng, a[0], a[1]),
		kind: 0,
		phase: rng() * Math.PI * 2,
		z: rng() < 0.3 ? 0.4 : rng() < 0.65 ? 0.7 : 1,
	};
}

function makePetal(rng: () => number, w: number, h: number): WeatherParticle {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 16,
		vy: 10 + rng() * 16,
		s: 4 + rng() * 5,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 1.2,
		a: 0.35 + rng() * 0.4,
		kind: 1,
		phase: rng() * Math.PI * 2,
		z: 0.5 + rng() * 0.5,
	};
}

function makeLeaf(rng: () => number, w: number, h: number): WeatherParticle {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 20,
		vy: 12 + rng() * 18,
		s: 5 + rng() * 6,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 1.6,
		a: 0.4 + rng() * 0.4,
		kind: 2,
		phase: rng() * Math.PI * 2,
		z: 0.5 + rng() * 0.5,
	};
}

function rainCount(h: number, profile: WeatherProfile): number {
	const { min, max } = profile.rain;
	return Math.round(min + ((max - min) * Math.min(h, 900)) / 900);
}

export function initCityWeather(w: number, h: number, base: number, weather: CityWeather, rng: () => number): CityWeatherState {
	const profile = WEATHER_PROFILES[weather];
	const rain: Array<WeatherParticle> = [];
	const n = rainCount(h, profile);
	for (let i = 0; i < n; i++) rain.push(makeRain(rng, w, h, profile));
	const extras: Array<WeatherParticle> = [];
	for (let i = 0; i < profile.petals; i++) extras.push(makePetal(rng, w, h));
	for (let i = 0; i < profile.leaves; i++) extras.push(makeLeaf(rng, w, h));
	return { weather, rain, extras, splashes: [], lightning: 0, w, h, base };
}

export function retuneWeather(state: CityWeatherState, weather: CityWeather, rng: () => number): void {
	if (state.weather === weather) return;
	const next = initCityWeather(state.w, state.h, state.base, weather, rng);
	state.weather = weather;
	state.rain = next.rain;
	state.extras = next.extras;
}

function wrap(p: WeatherParticle, w: number, h: number, pad: number): void {
	if (p.x < -pad) p.x = w + pad;
	if (p.x > w + pad) p.x = -pad;
	if (p.y < -pad) p.y = h + pad;
	if (p.y > h + pad) p.y = -pad;
}

function stepParticle(p: WeatherParticle, dt: number, w: number, h: number, wind: number, t: number): void {
	const sway = Math.sin(t * 0.9 + p.phase) * 5 * p.z;
	p.x += (p.vx * p.z + wind * p.z + sway) * dt;
	p.y += p.vy * p.z * dt;
	p.r += p.vr * dt;
	wrap(p, w, h, 16);
}

/**
 * Advance and paint the weather layer. All rain is stroked in one path (plus
 * at most two extra batches for sleet and one for extras). No blur filters.
 */
export function paintCityWeather(
	ctx: CanvasRenderingContext2D,
	state: CityWeatherState,
	opts: {
		dt: number;
		t: number;
		wind: number;
		dark: boolean;
		reduced: boolean;
		rng: () => number;
	},
): void {
	const profile = WEATHER_PROFILES[state.weather];
	const { w, h, base } = state;
	const { dt, t, wind, dark, reduced, rng } = opts;

	if (profile.tint) {
		ctx.fillStyle = dark ? profile.tint.dark : profile.tint.light;
		ctx.fillRect(0, 0, w, h);
	}

	if (!reduced) {
		for (const p of state.rain) {
			const prevY = p.y;
			stepParticle(p, dt, w, h, wind, t);
			if (prevY < base && p.y >= base && state.splashes.length < SPLASH_POOL) {
				state.splashes.push({ x: p.x, y: base + rng() * 3, r: 1, a: 0.45 * p.a, life: 1 });
			}
		}
		for (const p of state.extras) stepParticle(p, dt, w, h, wind * 0.6, t);
		for (let i = state.splashes.length - 1; i >= 0; i--) {
			const s = state.splashes[i];
			if (!s) continue;
			s.life -= dt * 2.4;
			s.r += dt * 14;
			s.a *= 0.92;
			if (s.life <= 0 || s.a < 0.03) state.splashes.splice(i, 1);
		}

		if (profile.lightning && state.lightning <= 0 && rng() < dt * 0.06) state.lightning = 0.22 + rng() * 0.18;
		if (state.lightning > 0) state.lightning = Math.max(0, state.lightning - dt * 1.6);
	}

	const rainColor = profile.sleet ? (dark ? "#d0d8e4" : "#6a7484") : dark ? "#9aa8c0" : "#4a5870";
	ctx.save();
	ctx.strokeStyle = rainColor;
	ctx.lineWidth = profile.sleet ? 0.7 : 0.85;
	ctx.globalAlpha = 0.5;
	ctx.beginPath();
	for (const p of state.rain) {
		ctx.moveTo(p.x, p.y);
		ctx.lineTo(p.x + p.vx * 0.035, p.y + p.s);
	}
	ctx.stroke();
	if (profile.sleet) {
		ctx.fillStyle = dark ? "#e8eef6" : "#8a94a4";
		ctx.beginPath();
		for (const p of state.rain) {
			if (p.phase > 2.2) ctx.rect(p.x - p.s * 0.15, p.y, p.s * 0.35, p.s * 0.35);
		}
		ctx.globalAlpha = 0.7;
		ctx.fill();
	}
	ctx.restore();

	if (state.splashes.length) {
		ctx.save();
		ctx.strokeStyle = rainColor;
		ctx.lineWidth = 0.7;
		ctx.beginPath();
		for (const s of state.splashes) {
			ctx.globalAlpha = s.a;
			ctx.moveTo(s.x + s.r, s.y);
			ctx.ellipse(s.x, s.y, s.r, s.r * 0.35, 0, 0, Math.PI * 2);
		}
		ctx.globalAlpha = 0.45;
		ctx.stroke();
		ctx.restore();
	}

	for (const p of state.extras) {
		ctx.globalAlpha = p.a;
		if (p.kind === 1) {
			ctx.fillStyle = dark ? "#e8a0b0" : "#c96a7c";
			drawPetal(ctx, p.x, p.y, p.s, p.r);
		} else {
			ctx.fillStyle = dark ? "#c45a3a" : "#b8361e";
			ctx.strokeStyle = ctx.fillStyle;
			drawMaple(ctx, p.x, p.y, p.s, p.r);
		}
	}
	ctx.globalAlpha = 1;

	if (state.lightning > 0) {
		ctx.fillStyle = `rgba(255, 250, 235, ${state.lightning})`;
		ctx.fillRect(0, 0, w, h);
	}
}
