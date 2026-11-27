import { createWaveSim } from "./waveSim.ts";
import type { Fish } from "./fishTypes.ts";
import type { Drop, Wave } from "./simTypes.ts";
import type { LiveValues } from "./startAsciiSharks.ts";
import type { WaterConfig, WaterSnapshot } from "./types.ts";

/** What the water needs from the scene. */
export interface WaterSurfaceEnv {
	live: { current: LiveValues };
	reduceMotion: MediaQueryList;
	rand: () => number;
	cellWidth: number;
	cellHeight: number;
	fish: () => Array<Fish>;
	width: () => number;
	height: () => number;
	cols: () => number;
	rows: () => number;
}

export interface WaterSurface {
	readonly waves: Array<Wave>;
	readonly drops: Array<Drop>;
	readonly waveSim: ReturnType<typeof createWaveSim>;
	/** during a water crossfade the outgoing look is rendered once more per frame with these settings */
	waterOld: WaterSnapshot | null;
	/** water intensity as a number: 0 low, 1 medium, 2 high */
	waterLevelN: () => number;
	waterConfig: () => { lively: boolean; shimmer: boolean; ripples: boolean; pointer: boolean } | null;
	/** a ripple ring on the surface (amp ~0.3 faint .. 1 strong) */
	addWave: (x: number, y: number, amp: number, rippleSpeed?: number, life?: number) => void;
	/** pad sway (px) and swell speed for the current water level */
	swayOf: () => Array<number>;
	/** a point `dist` px back along a fish's path (its tail, for ripples) */
	pathPoint: (f: Fish, dist: number) => readonly [number, number];
	step: (dt: number) => void;
}

/** The water surface: ring waves, the simulated height field, wakes, and splash droplets. */
export function createWaterSurface(env: WaterSurfaceEnv): WaterSurface {
	const { live, reduceMotion, rand, cellWidth, cellHeight } = env;
	const waves: Array<Wave> = [];
	/** during a water crossfade the outgoing look is rendered once more per frame with these settings */
	let waterOld: WaterSnapshot | null = null;
	/** water intensity as a number: 0 low, 1 medium, 2 high */
	const waterLevelN = () => {
		const v = (waterOld ?? live.current).waterIntensity;
		return v === "high" ? 2 : v === "medium" ? 1 : 0;
	};
	const waterConfig = () => {
		const v = (waterOld ?? live.current).water;
		if (!v || v === "none") return null;
		const o: WaterConfig = typeof v === "object" ? v : { level: v === "lively" ? "lively" : "calm" };
		const lively = o.level === "lively";
		return { lively, shimmer: o.shimmer ?? true, ripples: o.ripples ?? true, pointer: o.pointer ?? (lively || waterLevelN() > 0) };
	};
	/** a ripple ring on the surface (amp ~0.3 faint .. 1 strong) */
	const addWave = (x: number, y: number, amp: number, rippleSpeed = 36, life = 2.2) => {
		const wc = waterConfig();
		if (!wc || !wc.ripples || reduceMotion.matches) return;
		if (x < -40 || y < -40 || x > env.width() + 40 || y > env.height() + 40) return;
		const lv = waterLevelN();
		if (waves.length >= (lv ? 20 : 48)) waves.shift();
		// medium / high: soft rings that fade sooner; the simulated surface only gets a small dip (gentle refraction)
		waves.push({
			x,
			y,
			age: 0,
			life: life * (wc.lively ? 1.15 : 1),
			ringSpeed: rippleSpeed * (lv ? 1.1 : 1),
			amp: Math.min(1, amp * (wc.lively ? 1.15 : 0.85)),
		});
		if (lv) waveSim.splash(x, y, amp * (lv === 2 ? 1.1 : 0.8) * (wc.lively ? 1.1 : 1), 10 + amp * 6);
	};
	const waveSim = createWaveSim(cellWidth, cellHeight);
	const drops: Array<Drop> = [];
	/** pad sway (px) and swell speed for the current water level */
	const swayOf = () => {
		const wc = waterConfig();
		const k = 1 + waterLevelN() * 0.5;
		return wc ? (wc.lively ? [3 * k, 1.6] : [1.4 * k, 1]) : [0, 1];
	};
	/** a point `dist` px back along a fish's path (its tail, for ripples) */
	const pathPoint = (f: Fish, dist: number) => {
		const p = f.path;
		let acc = 0;
		for (let k = p.length - 2; k >= 2; k -= 2) {
			acc += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
			if (acc >= dist) return [p[k - 2], p[k - 1]] as const;
		}
		return [p[0], p[1]] as const;
	};

	const step = (dt: number): void => {
		// water: age the rings; fish near the surface ring the water when they turn hard or burst,
		// the Enten koi trail rings off their tails, fast fish leave a ringed wake when lively
		for (let k = waves.length - 1; k >= 0; k--) {
			waves[k].age += dt;
			if (waves[k].age > waves[k].life) waves.splice(k, 1);
		}
		const wc = waterConfig();
		const cdK = wc && waterLevelN() ? 1.8 : 1; // medium / high: fish ring the water less often
		if (wc && wc.ripples) {
			for (const f of env.fish()) {
				f.rippleCd -= dt;
				if (f.rippleCd > 0 || f.ghost || f.carried) continue;
				if (f.orbit) {
					const [tx, ty] = pathPoint(f, f.length * 0.92);
					addWave(tx, ty, wc.lively ? 0.6 : 0.42, 24, 2);
					f.rippleCd = (wc.lively ? 0.9 : 1.6) * (0.85 + rand() * 0.3) * cdK;
					continue;
				}
				if (f.depth > 0.35) continue;
				const turning = Math.abs(f.angVel) > 1.1 && f.v > 22;
				const fast = f.v > f.speed * 1.5 && f.v > 40;
				if (turning || (fast && wc.lively)) {
					const [px, py] = fast && !turning ? pathPoint(f, f.length * 0.7) : [f.x, f.y];
					addWave(px, py, turning ? 0.65 : 0.35, turning ? 34 : 22, turning ? 2 : 1.2);
					f.rippleCd = (turning ? (wc.lively ? 0.7 : 1.5) : 0.35) * cdK;
				}
			}
		}
		const lvW = wc && !reduceMotion.matches ? waterLevelN() : 0;
		if (lvW && wc) {
			// wakes: fish near the surface drag a trail of small dips behind them (Enten koi always)
			if (wc.ripples)
				for (const f of env.fish()) {
					if (f.ghost || f.carried) continue;
					const near = f.orbit ? 1 : 1 - f.depth / 0.6;
					if (near <= 0 || f.v < 8) continue;
					const [px, py] = pathPoint(f, f.length * 0.75);
					waveSim.splash(px, py, near * Math.min(1.2, f.v / 70) * dt * (lvW === 2 ? 0.7 : 0.4), 8);
				}
			waveSim.step(dt, lvW, wc.lively, env.cols(), env.rows());
			// splash droplets arc out and drip back in
			for (let k = drops.length - 1; k >= 0; k--) {
				const d = drops[k];
				d.x += d.vx * dt;
				d.y += d.vy * dt;
				d.vz -= 520 * dt;
				d.z += d.vz * dt;
				if (d.z <= 0) {
					drops.splice(k, 1);
					addWave(d.x, d.y, 0.22, 24, 1.1); // a tiny ring where it drips back in
				}
			}
		} else drops.length = 0;
	};

	return {
		waves,
		drops,
		waveSim,
		get waterOld() {
			return waterOld;
		},
		set waterOld(v: WaterSnapshot | null) {
			waterOld = v;
		},
		waterLevelN,
		waterConfig,
		addWave,
		swayOf,
		pathPoint,
		step,
	};
}
