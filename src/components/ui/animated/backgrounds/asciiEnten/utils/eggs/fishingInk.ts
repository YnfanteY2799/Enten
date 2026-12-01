/**
 * Paints the fishing egg into an effect buffer each frame (over the water and the fish): the line from the rod's tip
 * (slack, sagging while it waits, taut while a fish fights), the bobber (red over white, flying in on a cast, bobbing,
 * dipping under when a fish takes it, a little ring of foam round it) and the sakura petals (drifting down, then
 * floating; at the end of their time they fade on the surface, or sink, going dim and blue).
 */
import { fxPut, clearFx, makeFxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import type { FishingEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/fishingEgg.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

const LINE_INK = 32;
const BOB_RED: RGB = [214, 52, 38];
const BOB_WHITE: RGB = [232, 230, 222];
const SAKURA: RGB = [255, 178, 196];
const SAKURA_LT: RGB = [255, 214, 224];

export function createFishingInk(env: { fishing: FishingEgg }) {
	const { fishing } = env;
	let fx = makeFxBuf(0, 0);

	/** a glyph for a line running along (dx, dy) */
	const lineGlyph = (dx: number, dy: number) => {
		const ax = Math.abs(dx);
		const ay = Math.abs(dy) * 1.55; // (cells are taller than wide)
		if (ay < ax * 0.4) return "-";
		if (ax < ay * 0.4) return "|";
		return dx * dy > 0 ? "\\" : "/";
	};

	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number }) => {
		const { cols, rows, t, cw, ch } = p;
		if (fx.cols !== cols || fx.rows !== rows) fx = makeFxBuf(cols, rows);
		else clearFx(fx);
		if (fishing.phase === "off" && !fishing.petals.length) return false;
		const put = (x: number, y: number, g: string, ink: number, a: number, tile?: RGB | null, over = false) =>
			fxPut(fx, Math.floor(x / cw), Math.floor(y / ch), g, ink, a, tile, over);

		// the petals first (the line and the bobber go over them)
		for (const pe of fishing.petals) {
			const falling = pe.t < 0;
			const life = falling ? 1 : 1;
			const end = falling ? 0 : Math.max(0, (pe.t - 8.5) / 1.5); // the last moments: fading or sinking
			const a = pe.vis * life * (falling ? Math.min(1, (240 - pe.z) / 60) : 1 - end * (pe.fade ? 1 : 0.6));
			if (a <= 0.03) continue;
			const x = pe.x;
			const y = pe.y - pe.z * 0.55;
			const turn = Math.sin(t * (falling ? 3 : 0.5) + pe.ph);
			if (falling) {
				// still in the air: a small turning petal, and its shadow on the water below
				put(x, y, turn > 0 ? "(" : ")", 1, a, turn > 0.6 ? SAKURA_LT : SAKURA);
				put(x + cw, y, turn > 0 ? ")" : "(", 9, a * 0.8, SAKURA_LT);
				put(pe.x, pe.y, "·", 31, a * 0.35);
			} else {
				const sinking = !pe.fade && end > 0;
				const col: RGB = sinking ? [SAKURA[0] * (1 - end * 0.6), SAKURA[1] * (1 - end * 0.4), SAKURA[2] * (1 - end * 0.1)] : SAKURA;
				// on the water: a five-petal blossom seen small, two cells, lying still but turning slowly
				const lt: RGB | null = sinking ? [col[0] * 0.85, col[1] * 0.9, col[2]] : SAKURA_LT;
				put(x, y, "*", sinking ? 20 : 1, a, col);
				put(x - cw, y, turn > 0 ? "(" : "<", 9, a * 0.85, lt);
				put(x + cw, y, turn > 0 ? ")" : ">", 9, a * 0.85, lt);
			}
		}

		const bo = fishing.bobber;
		const lv = fishing.lineVis;
		if (lv > 0.01) {
			// the line: from the rod's tip down to the bobber (or the hooked fish's mouth), sagging while slack
			const hk = fishing.hooked;
			const st = hk?.hooked?.stage;
			const snap = fishing.snap;
			// a snapped line: its cut end whips back up to the rod
			const whip = snap < 0 ? 0 : 1 - (1 - snap) ** 2;
			const ex0 = st === "struggle" || st === "reel" ? hk!.x : bo.x;
			const ey0 = (st === "struggle" || st === "reel" ? hk!.y : bo.y) - bo.z * 0.55;
			const ex = ex0 + (fishing.anchor.x - ex0) * whip;
			const ey = ey0 + (fishing.anchor.y - ey0) * whip;
			const ax = fishing.anchor.x;
			const ay = fishing.anchor.y;
			const sag =
				(1 - fishing.tension) * Math.min(160, Math.hypot(ex - ax, ey - ay) * 0.22) * (snap < 0 ? 1 : 1 - snap * 0.5) -
				(snap < 0 ? 0 : Math.sin(snap * Math.PI) * 40);
			const mx = (ax + ex) / 2;
			const my = (ay + ey) / 2 + sag;
			const len = Math.hypot(ex - ax, ey - ay) + sag;
			const n = Math.max(8, Math.ceil(len / (cw * 0.6)));
			for (let k = 0; k <= n; k++) {
				const u = k / n;
				const x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * mx + u * u * ex;
				const y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * my + u * u * ey;
				const dx = 2 * (1 - u) * (mx - ax) + 2 * u * (ex - mx);
				const dy = 2 * (1 - u) * (my - ay) + 2 * u * (ey - my);
				// a faint shimmer runs along it
				const sh = 0.7 + 0.25 * Math.sin(u * 30 - t * 4);
				put(x, y, lineGlyph(dx, dy), LINE_INK, lv * sh, [58 * sh, 58 * sh, 52 * sh], true);
			}
			if (st !== "reel" && st !== "struggle" && fishing.snap < 0.5) {
				// the bobber: red over white, bobbing on the swell (pulled under while a fish fights)
				const bob = bo.z > 0 ? 0 : Math.sin(t * 2.2) * 1.5;
				const by = bo.y - bo.z * 0.55 + bob;
				const under = bo.dip;
				put(bo.x, by - ch * 0.5, "^", 26, lv * (1 - under * 0.6), [BOB_RED[0] * (1 - under * 0.5), BOB_RED[1], BOB_RED[2]], true);
				if (under < 0.5) put(bo.x, by + ch * 0.5, "o", 33, lv * (1 - under * 2), BOB_WHITE, true);
				if (bo.z <= 0) {
					// a little ring of foam round it on the water
					const fa = lv * (0.45 + 0.25 * Math.sin(t * 2.2));
					put(bo.x - cw, by + ch * 0.5, "(", 20, fa);
					put(bo.x + cw, by + ch * 0.5, ")", 20, fa);
				}
			}
		}
		return fx.touched.length > 0;
	};

	return {
		paint,
		get fx() {
			return fx;
		},
	};
}
