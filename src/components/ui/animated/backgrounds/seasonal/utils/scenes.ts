import { createSkyline, resizeSkyline, drawCitySilhouette, stepWindows, drawWindows, type CitySkyline, type LightTone } from "./cityLights.ts";
import { drawMaple, drawNeonSign, drawPetal, drawRails, drawVending } from "../utils/sprites.ts";
import { drawRecord, risingNotes, type RecordInk } from "./themes/sound.ts";
import { drawBeacons, drawPlane, drawTraffic, drawTrain } from "./cityLife.ts";
import { drawCat, flock, glow, tube } from "./life.ts";
import { initCityWeather, retuneWeather, paintCityWeather, type CityWeatherState } from "./cityWeather.ts";
import { count, fillParticles, paintKanji, resizeKeep, step } from "./particles.ts";
import { FESTIVAL_SCENES } from "./festivals/index.ts";
import { THEME_SCENES } from "./themes/index.ts";
import { createSlot, quietLane, type Slot } from "./themes/shared.ts";
import { INK_FONT, clamp } from "./math.ts";

import type { SceneId, ScenePainter, SceneContext } from "../utils/types.ts";
import type { ParticleState, Seed } from "./particles.ts";

/** Kanji and signs stand on the open right side, clear of the nav labels. Fraction of the width. */
const OPEN_X = 0.74;

/* ---------- Autumn 紅葉 ---------- */

function mapleP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.55) * 10,
		vy: 12 + rng() * 22,
		s: 5 + rng() * 9,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 0.8,
		a: 0.28 + rng() * 0.35,
		kind: rng() < 0.3 ? 1 : 0,
		phase: rng() * Math.PI * 2,
	};
}

const autumn: ScenePainter<ParticleState> = {
	id: "autumn",
	veil: { light: "rgba(242,237,227,0.1)", dark: "rgba(22,21,17,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "秋",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 18, 32), w, h, rng, mapleP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, mapleP, count(h, 18, 32)),
	frame: (s, c) => {
		const colors = c.dark ? ["#c45a3a", "#b8893a", "#8a3a28", "#d9a15c"] : ["#b8361e", "#9c7a32", "#8a3a28", "#c45a3a"];
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.7 + p.phase) * 8 * c.dt;
			step(p, c.dt, c.w, c.h, 20, c);
			c.ctx.save();
			c.ctx.globalAlpha = p.a;
			c.ctx.fillStyle = colors[p.kind + (p.s > 10 ? 2 : 0)] ?? colors[0];
			c.ctx.strokeStyle = c.ctx.fillStyle;
			if (p.kind === 0) drawMaple(c.ctx, p.x, p.y, p.s, p.r);
			else {
				c.ctx.font = `${Math.round(p.s * 1.6)}px ${INK_FONT}`;
				c.ctx.textAlign = "center";
				c.ctx.textBaseline = "middle";
				c.ctx.fillText(p.phase > 2 ? "紅" : "葉", p.x, p.y);
			}
			c.ctx.restore();
		}
		paintKanji(c, "秋", c.dark ? "#c45a3a" : "#8a3a28", c.dark ? 0.16 : 0.14);
	},
};

/* ---------- Winter 雪 ---------- */

function snowP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 6,
		vy: 8 + rng() * 16,
		s: 6 + rng() * 10,
		r: 0,
		vr: 0,
		a: 0.25 + rng() * 0.4,
		kind: rng() < 0.2 ? 1 : 0,
		phase: rng() * Math.PI * 2,
	};
}

const winter: ScenePainter<ParticleState> = {
	id: "winter",
	veil: { light: "rgba(236,241,246,0.1)", dark: "rgba(14,18,24,0.11)" },
	fieldGlyphs: "、。・※",
	kanji: "雪",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 22, 36), w, h, rng, snowP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, snowP, count(h, 22, 36)),
	frame: (s, c) => {
		c.ctx.fillStyle = c.dark ? "#d7e3ee" : "#6a7d90";
		c.ctx.font = `13px ${INK_FONT}`;
		c.ctx.textAlign = "center";
		c.ctx.textBaseline = "middle";
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.8 + p.phase) * 10 * c.dt;
			step(p, c.dt, c.w, c.h, 16, c);
			c.ctx.globalAlpha = p.a;
			if (p.kind === 1) {
				c.ctx.font = `${Math.round(p.s)}px ${INK_FONT}`;
				c.ctx.fillText("雪", p.x, p.y);
			} else {
				c.ctx.beginPath();
				c.ctx.arc(p.x, p.y, p.s * 0.18, 0, Math.PI * 2);
				c.ctx.fill();
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "雪", c.dark ? "#8aa0b5" : "#5a6e82", 0.16);
	},
};

/* ---------- Spring 桜 ---------- */

function petalP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: 6 + rng() * 10,
		vy: 10 + rng() * 18,
		s: 4 + rng() * 6,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 1.2,
		a: 0.3 + rng() * 0.4,
		kind: rng() < 0.15 ? 1 : 0,
		phase: rng() * Math.PI * 2,
	};
}

const spring: ScenePainter<ParticleState> = {
	id: "spring",
	veil: { light: "rgba(247,240,240,0.1)", dark: "rgba(22,16,18,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "桜",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 20, 34), w, h, rng, petalP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, petalP, count(h, 20, 34)),
	frame: (s, c) => {
		const fill = c.dark ? "#e8a0b0" : "#c96a7c";
		// a faint ink branch along the left
		c.ctx.save();
		c.ctx.strokeStyle = c.dark ? "rgba(200,160,160,0.22)" : "rgba(80,40,40,0.2)";
		c.ctx.lineWidth = 1.4;
		c.ctx.beginPath();
		c.ctx.moveTo(c.w * 0.08, -4);
		c.ctx.quadraticCurveTo(c.w * 0.2, c.h * 0.3, c.w * 0.04, c.h * 0.7);
		c.ctx.stroke();
		c.ctx.restore();
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.9 + p.phase) * 6 * c.dt;
			step(p, c.dt, c.w, c.h, 18, c);
			c.ctx.globalAlpha = p.a;
			c.ctx.fillStyle = fill;
			if (p.kind === 1) {
				c.ctx.font = `${Math.round(p.s * 2)}px ${INK_FONT}`;
				c.ctx.textAlign = "center";
				c.ctx.textBaseline = "middle";
				c.ctx.fillText("桜", p.x, p.y);
			} else {
				drawPetal(c.ctx, p.x, p.y, p.s, p.r);
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "桜", c.dark ? "#e8a0b0" : "#a14b5c", 0.16);
	},
};

/* ---------- Summer 蛍 ---------- */

function fireP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * (h * 0.85),
		vx: (rng() - 0.5) * 14,
		vy: (rng() - 0.5) * 10,
		s: 2 + rng() * 2.2,
		r: 0,
		vr: 0,
		a: 0.4,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

const summer: ScenePainter<ParticleState> = {
	id: "summer",
	veil: { light: "rgba(228,236,230,0.1)", dark: "rgba(10,16,14,0.11)" },
	fieldGlyphs: "、。｜ゝ",
	kanji: "蛍",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 14, 24), w, h, rng, fireP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, fireP, count(h, 14, 24)),
	frame: (s, c) => {
		// reeds at the bottom
		c.ctx.save();
		c.ctx.strokeStyle = c.dark ? "rgba(120,180,130,0.28)" : "rgba(50,90,55,0.28)";
		c.ctx.lineWidth = 1;
		for (let i = 0; i < 7; i++) {
			const x = 8 + i * (c.w / 6.4);
			c.ctx.beginPath();
			c.ctx.moveTo(x, c.h + 4);
			c.ctx.quadraticCurveTo(x + Math.sin(c.t * 0.5 + i) * 6, c.h - 40, x + 2, c.h - 70 - (i % 3) * 12);
			c.ctx.stroke();
		}
		c.ctx.restore();
		for (const p of s.particles) {
			p.vx += Math.sin(c.t * 0.6 + p.phase) * 4 * c.dt;
			p.vy += Math.cos(c.t * 0.5 + p.phase * 1.3) * 3 * c.dt;
			p.vx = clamp(p.vx, -18, 18);
			p.vy = clamp(p.vy, -14, 14);
			step(p, c.dt, c.w, c.h, 12, c);
			const pulse = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(c.t * 2.2 + p.phase));
			const g = c.ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 5);
			g.addColorStop(0, `rgba(210,255,140,${0.85 * pulse})`);
			g.addColorStop(0.4, `rgba(160,220,80,${0.35 * pulse})`);
			g.addColorStop(1, "rgba(160,220,80,0)");
			c.ctx.fillStyle = g;
			c.ctx.beginPath();
			c.ctx.arc(p.x, p.y, p.s * 5, 0, Math.PI * 2);
			c.ctx.fill();
		}
		paintKanji(c, "蛍", c.dark ? "#b5d46a" : "#5a7a30", 0.16);
	},
};

/* ---------- Tokyo family ---------- */

const RECORD_DUSK: RecordInk = { disc: "#140f12", groove: "#c8a888", label: "#c4703a", mark: "#fbe6c8", shine: "#ffdcb0" };
const RECORD_NIGHT: RecordInk = { disc: "#0a0d14", groove: "#8fb0c4", label: "#c99632", mark: "#1a1408", shine: "#bfe8ff" };
const RECORD_DAY: RecordInk = { disc: "#33292a", groove: "#b8a494", label: "#b0621e", mark: "#fbeccd", shine: "#fff0d8" };

type CitySceneState = {
	w: number;
	h: number;
	skyline: CitySkyline;
	weather: CityWeatherState;
	record: Slot;
	seed: number;
	rng: () => number;
};

function initCity(w: number, h: number, rng: () => number, seed: number): CitySceneState {
	const skyline = createSkyline(w, h, seed);
	return { w, h, skyline, weather: initCityWeather(w, h, skyline.base, "spring", rng), record: createSlot(), seed, rng };
}

function resizeCity(s: CitySceneState, w: number, h: number): void {
	s.skyline = resizeSkyline(s.skyline, w, h, s.seed);
	s.weather.w = w;
	s.weather.h = h;
	s.weather.base = s.skyline.base;
	s.w = w;
	s.h = h;
}

function paintCityLayer(s: CitySceneState, c: SceneContext, opts: { ink: string; alpha: number; tone: LightTone }): void {
	retuneWeather(s.weather, c.weather, s.rng);
	drawCitySilhouette(c.ctx, s.skyline, opts.ink, opts.alpha);
	stepWindows(s.skyline, c.hour, c.dt, c.t, c.reduced);
	drawWindows(c.ctx, s.skyline, opts.tone, { dark: c.dark, reflect: true });
	drawBeacons(c, s.skyline);
	drawTraffic(c, s.skyline);
	paintCityWeather(c.ctx, s.weather, { dt: c.dt, t: c.t, wind: c.wind, dark: c.dark, reduced: c.reduced, rng: s.rng });
}

const tokyo: ScenePainter<CitySceneState> = {
	id: "tokyo",
	veil: { light: "rgba(243,244,246,0.09)", dark: "rgba(18,20,24,0.1)" },
	fieldGlyphs: "、。｜-",
	kanji: "東",
	init: (w, h, rng) => initCity(w, h, rng, 11),
	resize: (s, w, h) => resizeCity(s, w, h),
	frame: (s, c) => {
		const ink = c.dark ? "#d0d4dc" : "#2a2e36";
		const red = c.dark ? "#ff4d5a" : "#c41428";
		paintKanji(c, "東", red, 0.16, OPEN_X);
		drawPlane(c, 2);
		paintCityLayer(s, c, { ink, alpha: c.dark ? 0.28 : 0.2, tone: "mixed" });
		drawRails(c.ctx, c.w, c.h, red, c.dark ? 0.35 : 0.28);
		drawTrain(c, c.h * 0.82, { body: c.dark ? "#2a2d36" : "#e9ebef", stripe: red, glass: c.dark ? "#ffe6b4" : "#5c6b80", light: "255,238,200" }, 1.2);
		quietLane(c, c.dark ? 0.6 : 0.8);
	},
};

const tokyoJazz: ScenePainter<CitySceneState> = {
	id: "tokyo-jazz",
	veil: { light: "rgba(239,232,224,0.09)", dark: "rgba(18,16,24,0.1)" },
	fieldGlyphs: "、。♩・",
	kanji: "暮",
	init: (w, h, rng) => initCity(w, h, rng, 13),
	resize: (s, w, h) => resizeCity(s, w, h),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		const amber = dark ? "#e8a05a" : "#8a5a18";
		const dusk = ctx.createLinearGradient(0, 0, 0, h);
		dusk.addColorStop(0, dark ? "rgba(80,40,70,0.16)" : "rgba(200,120,70,0.1)");
		dusk.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = dusk;
		ctx.fillRect(0, 0, w, h);
		paintKanji(c, "暮", amber, 0.16, OPEN_X);
		flock(c, { every: 15, length: 11, delay: 2, n: 9, y: 0.61, climb: 0.07, span: w * 0.019, color: dark ? "#e8c8a0" : "#5a4030", alpha: 0.6 });
		paintCityLayer(s, c, { ink: dark ? "#c8b8a0" : "#4a3a30", alpha: dark ? 0.26 : 0.2, tone: "warm" });
		const r = Math.min(w * 0.25, 62);
		drawRecord(c, s.record, w * 0.8, h * 0.812, r, dark ? RECORD_DUSK : RECORD_DAY, "暮", dark ? 0.85 : 0.75);
		risingNotes(c, {
			x: w * 0.74,
			y: h * 0.79,
			n: 8,
			seed: 12,
			rise: h * 0.24,
			spread: w * 0.3,
			size: w * 0.038,
			colors: [amber, dark ? "#f4cf9a" : "#b0621e"],
		});
		quietLane(c, dark ? 0.6 : 0.8);
	},
};

const tokyoNight: ScenePainter<CitySceneState> = {
	id: "tokyo-night",
	veil: { light: "rgba(232,234,244,0.09)", dark: "rgba(8,8,14,0.09)" },
	fieldGlyphs: "、。｜ネ",
	kanji: "夜",
	init: (w, h, rng) => initCity(w, h, rng, 17),
	resize: (s, w, h) => resizeCity(s, w, h),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		const violet = dark ? "#7c8cff" : "#3e4ec8";
		const cyan = dark ? "#4ec4d8" : "#0b7480";
		paintKanji(c, "夜", violet, 0.16, OPEN_X);
		drawPlane(c, 7);
		paintCityLayer(s, c, { ink: dark ? "#14141e" : "#3a3a4c", alpha: dark ? 0.78 : 0.42, tone: "cool" });
		drawNeonSign(ctx, "東京", w * 0.7, h * 0.535, Math.min(w * 0.28, 26), violet, INK_FONT, tube(c, 9, 3));
		drawRails(ctx, w, h, cyan, 0.25);
		drawTrain(c, h * 0.82, { body: dark ? "#1b1c2a" : "#4a4c62", stripe: violet, glass: dark ? "#cfe6ff" : "#e6f0ff", light: "206,228,255" }, 1.5);
		// The machine on the near side of the line, and the cat that likes its warmth
		const vend = { x: w * 0.9, y: h * 0.858 };
		glow(ctx, dark ? "78,196,216" : "11,116,128", vend.x, vend.y - 12, 34, (dark ? 0.5 : 0.34) * tube(c, 11, 6));
		drawVending(ctx, vend.x, vend.y - 8, 24, dark ? "rgba(120,220,236,0.9)" : "rgba(11,116,128,0.6)", dark ? "#12121a" : "#3a3a4c");
		drawCat(c, w * 0.79, vend.y, 19, dark ? "#05050a" : "#2a2a3a", dark ? "#8fe8f6" : "#d6f4f8");
		quietLane(c, dark ? 0.5 : 0.88);
	},
};

const tokyoJazzNight: ScenePainter<CitySceneState> = {
	id: "tokyo-jazz-night",
	veil: { light: "rgba(232,230,239,0.09)", dark: "rgba(8,10,18,0.1)" },
	fieldGlyphs: "、。♩ネ",
	kanji: "雨",
	init: (w, h, rng) => initCity(w, h, rng, 19),
	resize: (s, w, h) => resizeCity(s, w, h),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		const gold = dark ? "#e8b84a" : "#8a5a12";
		const blue = dark ? "#4ec8e8" : "#2a4e7a";
		paintKanji(c, "雨", blue, 0.16, OPEN_X);
		paintCityLayer(s, c, { ink: dark ? "#10141c" : "#3a3848", alpha: dark ? 0.68 : 0.36, tone: "warm" });
		drawNeonSign(ctx, "東京", w * 0.67, h * 0.5, 14, blue, INK_FONT, tube(c, 14, 8));
		drawNeonSign(ctx, "ジャズ", w * 0.67, h * 0.535, Math.min(w * 0.24, 22), gold, INK_FONT, tube(c, 9, 2));
		const r = Math.min(w * 0.25, 62);
		drawRecord(c, s.record, w * 0.8, h * 0.812, r, dark ? RECORD_NIGHT : RECORD_DAY, "雨", dark ? 0.88 : 0.75);
		risingNotes(c, {
			x: w * 0.74,
			y: h * 0.79,
			n: 8,
			seed: 15,
			rise: h * 0.25,
			spread: w * 0.3,
			size: w * 0.038,
			colors: [gold, blue, dark ? "#f6e2b0" : "#5a3a10"],
		});
		quietLane(c, dark ? 0.7 : 0.88);
	},
};

export const SCENES: Record<SceneId, ScenePainter> = {
	...THEME_SCENES,
	...FESTIVAL_SCENES,
	autumn: autumn as ScenePainter,
	winter: winter as ScenePainter,
	spring: spring as ScenePainter,
	summer: summer as ScenePainter,
	tokyo: tokyo as ScenePainter,
	"tokyo-jazz": tokyoJazz as ScenePainter,
	"tokyo-night": tokyoNight as ScenePainter,
	"tokyo-jazz-night": tokyoJazzNight as ScenePainter,
};
