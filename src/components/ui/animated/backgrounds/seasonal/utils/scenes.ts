import { createSkyline, resizeSkyline, drawCitySilhouette, stepWindows, drawWindows, type CitySkyline, type LightTone } from "./cityLights.ts";
import { drawLantern, drawMaple, drawMoon, drawNeonSign, drawNote, drawPetal, drawRails, drawSax, drawVending } from "../utils/sprites.ts";
import { initCityWeather, retuneWeather, paintCityWeather, type CityWeatherState } from "./cityWeather.ts";
import { INK_FONT, clamp } from "./math.ts";

import type { SceneId, ScenePainter, SceneContext } from "../utils/types.ts";

type P = {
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
	/** 0.35 back, 1 front — used for parallax and draw order. */
	z: number;
};

type Seed = Omit<P, "z"> & { z?: number };

function count(h: number, min: number, max: number): number {
	return Math.round(clamp(min + ((max - min) * h) / 900, min, max));
}

function wrap(p: P, w: number, h: number, pad: number): void {
	if (p.x < -pad) p.x = w + pad;
	if (p.x > w + pad) p.x = -pad;
	if (p.y < -pad) p.y = h + pad;
	if (p.y > h + pad) p.y = -pad;
}

function withDepth(p: Omit<P, "z"> & { z?: number }, rng: () => number): P {
	if (typeof p.z === "number") return p as P;
	const roll = rng();
	const z = roll < 0.3 ? 0.38 : roll < 0.65 ? 0.7 : 1;
	return { ...p, z };
}

function step(p: P, dt: number, w: number, h: number, pad: number, c?: SceneContext): void {
	const z = p.z || 1;
	const wind = c && !c.reduced ? c.wind * z : 0;
	const sway = c && !c.reduced ? Math.sin(c.t * 0.9 + p.phase) * 5 * z : 0;
	p.x += (p.vx * z + wind + sway) * dt;
	p.y += p.vy * z * dt;
	p.r += p.vr * dt;
	if (c?.pointer.inside && !c.reduced) {
		const dx = p.x - c.pointer.x;
		const dy = p.y - c.pointer.y;
		const d2 = dx * dx + dy * dy;
		const radius = 78;
		if (d2 < radius * radius && d2 > 0.25) {
			const d = Math.sqrt(d2);
			const force = (1 - d / radius) * 110 * z;
			p.x += (dx / d) * force * dt;
			p.y += (dy / d) * force * dt;
		}
	}
	wrap(p, w, h, pad);
}

function fillParticles(
	n: number,
	w: number,
	h: number,
	rng: () => number,
	make: (rng: () => number, w: number, h: number) => Omit<P, "z"> & { z?: number },
): Array<P> {
	const out: Array<P> = [];
	for (let i = 0; i < n; i++) out.push(withDepth(make(rng, w, h), rng));
	out.sort((a, b) => a.z - b.z);
	return out;
}

function resizeKeep<S extends { w: number; h: number; particles: Array<P> }>(
	state: S,
	w: number,
	h: number,
	rng: () => number,
	make: (rng: () => number, w: number, h: number) => Omit<P, "z"> & { z?: number },
	n: number,
): void {
	const sx = w / Math.max(1, state.w);
	const sy = h / Math.max(1, state.h);
	for (const p of state.particles) {
		p.x *= sx;
		p.y *= sy;
	}
	state.w = w;
	state.h = h;
	while (state.particles.length < n) state.particles.push(withDepth(make(rng, w, h), rng));
	if (state.particles.length > n) state.particles.length = n;
}

function paintKanji(c: SceneContext, ch: string, color: string, alpha: number): void {
	const { ctx, w, h, t, reduced } = c;
	const a = reduced ? alpha : alpha * (0.88 + 0.12 * Math.sin(t * 0.35));
	const size = Math.round(Math.min(w * 0.72, 96));
	const x = w * 0.52;
	const y = h * 0.62;
	ctx.save();
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = `700 ${size}px ${INK_FONT}`;
	ctx.fillStyle = color;
	ctx.globalAlpha = Math.min(0.18, a);
	ctx.fillText(ch, x + 0.7, y + 0.8);
	ctx.globalAlpha = Math.min(0.32, a * 1.7);
	ctx.fillText(ch, x, y);
	ctx.restore();
}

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

type ParticleState = { particles: Array<P>; w: number; h: number };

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

/* ---------- Christmas ---------- */

function xmasP(rng: () => number, w: number, h: number): Seed {
	const star = rng() < 0.18;
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 5,
		vy: 7 + rng() * 14,
		s: star ? 8 + rng() * 6 : 5 + rng() * 8,
		r: rng() * Math.PI,
		vr: (rng() - 0.5) * 0.4,
		a: 0.28 + rng() * 0.4,
		kind: star ? 1 : 0,
		phase: rng() * Math.PI * 2,
	};
}

const christmas: ScenePainter<ParticleState> = {
	id: "christmas",
	veil: { light: "rgba(243,236,228,0.1)", dark: "rgba(16,14,12,0.11)" },
	fieldGlyphs: "、。・※",
	kanji: "聖",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 18, 30), w, h, rng, xmasP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, xmasP, count(h, 18, 30)),
	frame: (s, c) => {
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.6 + p.phase) * 6 * c.dt;
			step(p, c.dt, c.w, c.h, 16, c);
			c.ctx.globalAlpha = p.a;
			if (p.kind === 1) {
				c.ctx.fillStyle = c.dark ? "#c7a257" : "#9c7a32";
				c.ctx.font = `${Math.round(p.s)}px ${INK_FONT}`;
				c.ctx.textAlign = "center";
				c.ctx.textBaseline = "middle";
				c.ctx.fillText("星", p.x, p.y);
			} else {
				c.ctx.fillStyle = c.dark ? "#d7e3ee" : "#6a7d90";
				c.ctx.beginPath();
				c.ctx.arc(p.x, p.y, p.s * 0.16, 0, Math.PI * 2);
				c.ctx.fill();
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "聖", c.dark ? "#c7a257" : "#9c7a32", 0.14);
	},
};

/* ---------- Shōgatsu ---------- */

function stampP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: 0,
		vy: -4 - rng() * 8,
		s: 12 + rng() * 16,
		r: (rng() - 0.5) * 0.3,
		vr: 0,
		a: 0.12 + rng() * 0.18,
		kind: Math.floor(rng() * 3),
		phase: rng() * Math.PI * 2,
	};
}

const shogatsu: ScenePainter<ParticleState> = {
	id: "shogatsu",
	veil: { light: "rgba(247,242,232,0.1)", dark: "rgba(20,16,12,0.11)" },
	fieldGlyphs: "、。・○",
	kanji: "春",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 8, 14), w, h, rng, stampP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, stampP, count(h, 8, 14)),
	frame: (s, c) => {
		// rising-sun wash
		const g = c.ctx.createRadialGradient(c.w * 0.5, c.h * 0.2, 4, c.w * 0.5, c.h * 0.2, c.w * 0.9);
		g.addColorStop(0, c.dark ? "rgba(233,102,75,0.16)" : "rgba(184,54,30,0.12)");
		g.addColorStop(1, "rgba(0,0,0,0)");
		c.ctx.fillStyle = g;
		c.ctx.fillRect(0, 0, c.w, c.h);
		const marks = ["福", "春", "円"];
		for (const p of s.particles) {
			step(p, c.dt, c.w, c.h, 24, c);
			c.ctx.save();
			c.ctx.translate(p.x, p.y);
			c.ctx.rotate(p.r);
			c.ctx.globalAlpha = p.a * (0.85 + 0.15 * Math.sin(c.t * 0.5 + p.phase));
			c.ctx.fillStyle = c.dark ? "#e9664b" : "#b8361e";
			c.ctx.font = `700 ${Math.round(p.s)}px ${INK_FONT}`;
			c.ctx.textAlign = "center";
			c.ctx.textBaseline = "middle";
			c.ctx.fillText(marks[p.kind] ?? "福", 0, 0);
			c.ctx.restore();
		}
		paintKanji(c, "正", c.dark ? "#e9664b" : "#b8361e", 0.14);
	},
};

/* ---------- Halloween ---------- */

function hallP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 8,
		vy: (rng() - 0.4) * 6,
		s: 8 + rng() * 10,
		r: (rng() - 0.5) * 0.2,
		vr: (rng() - 0.5) * 0.15,
		a: 0.45,
		kind: rng() < 0.55 ? 0 : 1,
		phase: rng() * Math.PI * 2,
	};
}

const halloween: ScenePainter<ParticleState> = {
	id: "halloween",
	veil: { light: "rgba(236,228,216,0.1)", dark: "rgba(14,12,16,0.11)" },
	fieldGlyphs: "、。・ヽ",
	kanji: "夜",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 8, 14), w, h, rng, hallP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, hallP, count(h, 8, 14)),
	frame: (s, c) => {
		drawMoon(c.ctx, c.w * 0.72, c.h * 0.16, Math.min(22, c.w * 0.14), c.dark ? "rgba(236,220,180,0.45)" : "rgba(160,140,90,0.35)");
		for (const p of s.particles) {
			p.y += Math.sin(c.t * 0.8 + p.phase) * 6 * c.dt;
			step(p, c.dt, c.w, c.h, 20, c);
			if (p.kind === 0) {
				c.ctx.globalAlpha = 0.85;
				c.ctx.fillStyle = c.dark ? "#e09a4a" : "#b86a20";
				c.ctx.strokeStyle = c.ctx.fillStyle;
				drawLantern(c.ctx, p.x, p.y, p.s * 0.45, c.dark ? "rgba(255,170,70,0.35)" : "rgba(220,130,40,0.3)");
			} else {
				c.ctx.globalAlpha = 0.28;
				c.ctx.fillStyle = c.dark ? "#c8c0d8" : "#3a3048";
				c.ctx.font = `${Math.round(p.s)}px ${INK_FONT}`;
				c.ctx.textAlign = "center";
				c.ctx.fillText("月", p.x, p.y);
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "夜", c.dark ? "#c8a0d0" : "#5a3a68", 0.16);
	},
};

/* ---------- Tanabata ---------- */

function tanaP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: 0,
		vy: 6 + rng() * 10,
		s: 10 + rng() * 16,
		r: (rng() - 0.5) * 0.15,
		vr: 0,
		a: 0.28 + rng() * 0.3,
		kind: Math.floor(rng() * 4),
		phase: rng() * Math.PI * 2,
	};
}

const tanabata: ScenePainter<ParticleState> = {
	id: "tanabata",
	veil: { light: "rgba(232,236,246,0.1)", dark: "rgba(10,14,24,0.11)" },
	fieldGlyphs: "、。・☆",
	kanji: "星",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 10, 18), w, h, rng, tanaP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, tanaP, count(h, 10, 18)),
	frame: (s, c) => {
		// milky way
		c.ctx.save();
		c.ctx.translate(c.w * 0.5, c.h * 0.4);
		c.ctx.rotate(-0.6);
		const milky = c.ctx.createLinearGradient(0, -20, 0, 20);
		milky.addColorStop(0, "rgba(0,0,0,0)");
		milky.addColorStop(0.5, c.dark ? "rgba(200,210,255,0.14)" : "rgba(80,90,140,0.1)");
		milky.addColorStop(1, "rgba(0,0,0,0)");
		c.ctx.fillStyle = milky;
		c.ctx.fillRect(-c.h, -24, c.h * 2, 48);
		c.ctx.restore();
		const strips = ["ね", "が", "い", "星"];
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.7 + p.phase) * 5 * c.dt;
			step(p, c.dt, c.w, c.h, 20, c);
			c.ctx.save();
			c.ctx.translate(p.x, p.y);
			c.ctx.rotate(p.r);
			c.ctx.globalAlpha = p.a;
			c.ctx.fillStyle = c.dark ? "#9bb0e8" : "#2d4f86";
			// tanzaku strip
			c.ctx.fillRect(-3, -p.s, 6, p.s * 1.6);
			c.ctx.fillStyle = c.dark ? "#efe6d0" : "#1b1916";
			c.ctx.font = `10px ${INK_FONT}`;
			c.ctx.textAlign = "center";
			c.ctx.fillText(strips[p.kind] ?? "星", 0, 0);
			c.ctx.restore();
		}
		paintKanji(c, "星", c.dark ? "#9bb0e8" : "#2d4f86", 0.16);
	},
};

/* ---------- Jazz (喫茶, warm) ---------- */

type JazzState = ParticleState & { angle: number };

function noteP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.4) * 8,
		vy: -8 - rng() * 12,
		s: 5 + rng() * 6,
		r: (rng() - 0.5) * 0.4,
		vr: (rng() - 0.5) * 0.3,
		a: 0.28 + rng() * 0.35,
		kind: rng() < 0.5 ? 1 : 0,
		phase: rng() * Math.PI * 2,
	};
}

function paintVinyl(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, dark: boolean, inkCol: string): void {
	ctx.save();
	ctx.translate(cx, cy);
	ctx.rotate(angle);
	ctx.strokeStyle = inkCol;
	ctx.lineWidth = 0.7;
	const rings = 9;
	for (let i = 2; i < rings; i++) {
		ctx.globalAlpha = dark ? 0.28 : 0.34;
		ctx.beginPath();
		ctx.arc(0, 0, (r * i) / rings, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.globalAlpha = dark ? 0.36 : 0.42;
	ctx.beginPath();
	ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
	ctx.fillStyle = inkCol;
	ctx.fill();
	ctx.restore();
}

const jazz: ScenePainter<JazzState> = {
	id: "jazz",
	veil: { light: "rgba(246,236,220,0.1)", dark: "rgba(22,16,12,0.1)" },
	fieldGlyphs: "、。・♩",
	kanji: "音",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 10, 18), w, h, rng, noteP), w, h, angle: 0 }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, noteP, count(h, 10, 18)),
	frame: (s, c) => {
		s.angle += c.dt * 0.08;
		// warm cafe lamp
		const lamp = c.ctx.createRadialGradient(c.w * 0.5, c.h * 0.08, 4, c.w * 0.5, c.h * 0.08, c.w * 1.1);
		lamp.addColorStop(0, c.dark ? "rgba(232,170,80,0.42)" : "rgba(200,140,50,0.32)");
		lamp.addColorStop(1, "rgba(0,0,0,0)");
		c.ctx.fillStyle = lamp;
		c.ctx.fillRect(0, 0, c.w, c.h);
		const vr = Math.min(c.w * 0.62, 86);
		paintVinyl(c.ctx, c.w * 0.55, c.h * 0.72, vr, s.angle, c.dark, c.dark ? "#e0c090" : "#6a4a22");
		drawSax(c.ctx, c.w * 0.22, c.h * 0.78, Math.min(22, c.w * 0.12), c.dark ? "#e0c090" : "#6a4a22", c.dark ? 0.28 : 0.22);
		for (const p of s.particles) {
			p.x += Math.sin(c.t * 0.6 + p.phase) * 5 * c.dt;
			step(p, c.dt, c.w, c.h, 18, c);
			c.ctx.globalAlpha = p.a;
			c.ctx.fillStyle = c.dark ? "#e0c090" : "#6a4a22";
			c.ctx.strokeStyle = c.ctx.fillStyle;
			if (p.kind === 0) drawNote(c.ctx, p.x, p.y, p.s, p.r, p.phase > 2);
			else {
				c.ctx.font = `${Math.round(p.s * 1.8)}px ${INK_FONT}`;
				c.ctx.textAlign = "center";
				c.ctx.textBaseline = "middle";
				c.ctx.fillText("音", p.x, p.y);
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "音", c.dark ? "#e0c090" : "#6a4a22", 0.16);
	},
};

/* ---------- Jazz Night (rain, neon, smoke) ---------- */

function rainP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: -8 - rng() * 6,
		vy: 90 + rng() * 70,
		s: 6 + rng() * 8,
		r: 0,
		vr: 0,
		a: 0.18 + rng() * 0.25,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

function smokeP(rng: () => number, w: number, h: number): Seed {
	return {
		x: w * 0.3 + rng() * w * 0.5,
		y: h * 0.55 + rng() * h * 0.3,
		vx: (rng() - 0.3) * 6,
		vy: -6 - rng() * 8,
		s: 10 + rng() * 18,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 0.2,
		a: 0.08 + rng() * 0.1,
		kind: 1,
		phase: rng() * Math.PI * 2,
	};
}

const jazzNight: ScenePainter<ParticleState> = {
	id: "jazz-night",
	veil: { light: "rgba(226,230,240,0.09)", dark: "rgba(8,10,18,0.1)" },
	fieldGlyphs: "、。｜ヽ",
	kanji: "夜",
	init: (w, h, rng) => {
		const rain = fillParticles(count(h, 20, 28), w, h, rng, rainP);
		const smoke = fillParticles(6, w, h, rng, smokeP);
		return { particles: [...rain, ...smoke], w, h };
	},
	resize: (s, w, h, rng) => {
		s.w = w;
		s.h = h;
		const rains = s.particles.filter((p) => p.kind === 0);
		const smokes = s.particles.filter((p) => p.kind === 1);
		const nRain = count(h, 20, 28);
		while (rains.length < nRain) rains.push(withDepth(rainP(rng, w, h), rng));
		rains.length = nRain;
		s.particles = [...rains, ...smokes];
	},
	frame: (s, c) => {
		drawMoon(c.ctx, c.w * 0.78, c.h * 0.14, Math.min(20, c.w * 0.13), c.dark ? "rgba(210,220,255,0.7)" : "rgba(80,90,130,0.5)");
		// neon sign wash — slow, not strobing
		const neon = 0.34 + 0.1 * Math.sin(c.t * 0.7);
		c.ctx.save();
		c.ctx.globalAlpha = neon;
		c.ctx.fillStyle = c.dark ? "#e9669a" : "#8a2a5a";
		c.ctx.font = `700 ${Math.round(Math.min(c.w * 0.28, 28))}px ${INK_FONT}`;
		c.ctx.textAlign = "left";
		c.ctx.fillText("ジャズ", c.w * 0.1, c.h * 0.62);
		c.ctx.fillStyle = c.dark ? "#4ad0c8" : "#146a72";
		c.ctx.font = `12px ${INK_FONT}`;
		c.ctx.fillText("夜", c.w * 0.12, c.h * 0.7);
		c.ctx.restore();
		for (const p of s.particles) {
			if (p.kind === 0) {
				step(p, c.dt, c.w, c.h, 8, c);
				c.ctx.globalAlpha = p.a;
				c.ctx.strokeStyle = c.dark ? "#9aa8c8" : "#4a5870";
				c.ctx.lineWidth = 0.8;
				c.ctx.beginPath();
				c.ctx.moveTo(p.x, p.y);
				c.ctx.lineTo(p.x + p.vx * 0.04, p.y + p.s);
				c.ctx.stroke();
				if (p.y > c.h - 18) {
					c.ctx.globalAlpha = p.a * 0.5;
					c.ctx.beginPath();
					c.ctx.ellipse(p.x, c.h - 6, 4, 1.4, 0, 0, Math.PI * 2);
					c.ctx.stroke();
				}
			} else {
				p.x += Math.sin(c.t * 0.5 + p.phase) * 8 * c.dt;
				step(p, c.dt, c.w, c.h, 30, c);
				c.ctx.globalAlpha = p.a;
				c.ctx.fillStyle = c.dark ? "#c8c4d8" : "#4a4658";
				c.ctx.beginPath();
				c.ctx.ellipse(p.x, p.y, p.s, p.s * 0.45, p.r, 0, Math.PI * 2);
				c.ctx.fill();
			}
		}
		c.ctx.globalAlpha = 1;
		paintKanji(c, "夜", c.dark ? "#8fabe2" : "#2d4f86", 0.16);
	},
};

/* ---------- Tokyo family ---------- */

type CitySceneState = {
	w: number;
	h: number;
	skyline: CitySkyline;
	weather: CityWeatherState;
	angle: number;
	seed: number;
	rng: () => number;
};

function initCity(w: number, h: number, rng: () => number, seed: number): CitySceneState {
	const skyline = createSkyline(w, h, seed);
	return {
		w,
		h,
		skyline,
		weather: initCityWeather(w, h, skyline.base, "spring", rng),
		angle: 0,
		seed,
		rng,
	};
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
	paintCityWeather(c.ctx, s.weather, {
		dt: c.dt,
		t: c.t,
		wind: c.wind,
		dark: c.dark,
		reduced: c.reduced,
		rng: s.rng,
	});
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
		paintCityLayer(s, c, { ink, alpha: c.dark ? 0.28 : 0.2, tone: "mixed" });
		drawRails(c.ctx, c.w, c.h, c.t, c.dark ? "#ff4d5a" : "#c41428", c.dark ? 0.35 : 0.28);
		paintKanji(c, "東", c.dark ? "#ff4d5a" : "#c41428", 0.16);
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
		s.angle += c.dt * 0.07;
		const dusk = c.ctx.createLinearGradient(0, 0, 0, c.h);
		dusk.addColorStop(0, c.dark ? "rgba(80,40,70,0.16)" : "rgba(200,120,70,0.1)");
		dusk.addColorStop(1, "rgba(0,0,0,0)");
		c.ctx.fillStyle = dusk;
		c.ctx.fillRect(0, 0, c.w, c.h);
		paintCityLayer(s, c, { ink: c.dark ? "#c8b8a0" : "#4a3a30", alpha: c.dark ? 0.26 : 0.2, tone: "warm" });
		paintVinyl(c.ctx, c.w * 0.72, c.h * 0.78, Math.min(c.w * 0.42, 58), s.angle, c.dark, c.dark ? "#e8a05a" : "#8a5a18");
		drawSax(c.ctx, c.w * 0.2, c.h * 0.76, Math.min(20, c.w * 0.11), c.dark ? "#e8a05a" : "#8a5a18", 0.28);
		paintKanji(c, "暮", c.dark ? "#e8a05a" : "#8a5a18", 0.16);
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
		paintCityLayer(s, c, { ink: c.dark ? "#14141e" : "#3a3a4c", alpha: c.dark ? 0.78 : 0.42, tone: "cool" });
		const flicker = 0.82 + 0.18 * Math.sin(c.t * 1.3);
		drawNeonSign(c.ctx, "東京", c.w * 0.1, c.h * 0.6, Math.min(c.w * 0.28, 26), c.dark ? "#7c8cff" : "#3e4ec8", INK_FONT, flicker);
		drawNeonSign(c.ctx, "夜", c.w * 0.12, c.h * 0.7, 13, c.dark ? "#4ec4d8" : "#0b7480", INK_FONT, 0.75 + 0.15 * Math.sin(c.t * 0.9 + 1));
		drawVending(c.ctx, c.w * 0.82, c.h * 0.7, 16, c.dark ? "rgba(78,196,216,0.8)" : "rgba(11,116,128,0.55)", c.dark ? "#12121a" : "#3a3a4c");
		drawRails(c.ctx, c.w, c.h, c.t, c.dark ? "#4ec4d8" : "#0b7480", 0.25);
		paintKanji(c, "夜", c.dark ? "#7c8cff" : "#3e4ec8", 0.16);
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
		s.angle += c.dt * 0.07;
		paintCityLayer(s, c, { ink: c.dark ? "#10141c" : "#3a3848", alpha: c.dark ? 0.68 : 0.36, tone: "warm" });
		const flicker = 0.8 + 0.2 * Math.sin(c.t * 1.1);
		drawNeonSign(c.ctx, "ジャズ", c.w * 0.08, c.h * 0.58, Math.min(c.w * 0.24, 22), c.dark ? "#e8b84a" : "#8a5a12", INK_FONT, flicker);
		drawNeonSign(c.ctx, "東京", c.w * 0.1, c.h * 0.68, 14, c.dark ? "#4ec8e8" : "#2a4e7a", INK_FONT, 0.7 + 0.15 * Math.sin(c.t * 0.8 + 2));
		paintVinyl(c.ctx, c.w * 0.7, c.h * 0.78, Math.min(c.w * 0.4, 54), s.angle, c.dark, c.dark ? "#e8b84a" : "#8a5a12");
		drawSax(c.ctx, c.w * 0.22, c.h * 0.74, Math.min(20, c.w * 0.11), c.dark ? "#e8b84a" : "#8a5a12", 0.3);
		drawVending(c.ctx, c.w * 0.86, c.h * 0.68, 14, c.dark ? "rgba(78,200,232,0.75)" : "rgba(42,78,122,0.5)", c.dark ? "#12161c" : "#3a3848");
		paintKanji(c, "雨", c.dark ? "#4ec8e8" : "#2a4e7a", 0.16);
	},
};

export const SCENES: Record<SceneId, ScenePainter> = {
	autumn: autumn as ScenePainter,
	winter: winter as ScenePainter,
	spring: spring as ScenePainter,
	summer: summer as ScenePainter,
	christmas: christmas as ScenePainter,
	shogatsu: shogatsu as ScenePainter,
	halloween: halloween as ScenePainter,
	tanabata: tanabata as ScenePainter,
	jazz: jazz as ScenePainter,
	"jazz-night": jazzNight as ScenePainter,
	tokyo: tokyo as ScenePainter,
	"tokyo-jazz": tokyoJazz as ScenePainter,
	"tokyo-night": tokyoNight as ScenePainter,
	"tokyo-jazz-night": tokyoJazzNight as ScenePainter,
};
