/**
 * Grabbable fish: press on a fish to pick it up, drag it around (it trails from where it was held, wriggling and
 * flicking its tail), let go and it lands with a splash and darts off. An Enten koi swims back to its slot on the
 * ring. Works on its own (`grabbable`, default true; it does not need `interactive`). Listens on the window in the
 * capture phase and hit-tests against the fish itself, so it works for a fixed background canvas with content layered
 * above it and for a canvas with `pointer-events: none`. A press that misses every fish, or lands on a link, button,
 * field, a `data-no-grab` element or anything that looks clickable (`cursor: pointer`), is left alone for the page.
 */
import { startle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import type { LiveValues } from "@/components/ui/animated/backgrounds/asciiEnten/utils/startAsciiSharks.ts";

/** points along the held body (head first) */
const N = 14;
/** presses on these are the page's, never a grab */
const PAGE_UI =
	"a,button,input,textarea,select,label,summary,[role=button],[role=link],[role=menuitem],[role=tab],[role=checkbox],[role=switch],[contenteditable=''],[contenteditable=true],[data-no-grab]";
/** an element the page made clickable some other way (a div with an onClick usually has `cursor: pointer`) */
const looksClickable = (el: Element): boolean => {
	try {
		return getComputedStyle(el).cursor === "pointer";
	} catch {
		return false;
	}
};

export interface GrabEnv {
	canvas: HTMLCanvasElement;
	live: { current: LiveValues };
	rand: () => number;
	fish: () => Array<Fish>;
	addWave: (x: number, y: number, amp: number, rippleSpeed: number, life: number) => void;
	/** a splash where the fish lands (ripple + droplets) */
	splash: (x: number, y: number) => void;
	/** holding a fish counts as activity (the eggs stay away while you play) */
	onActive: () => void;
	/** something else on the canvas may take a press first (a blade in the blades egg): true = taken */
	claim?: (x: number, y: number) => boolean;
}

export interface Grab {
	readonly held: Fish | null;
	/** `performance.now()` of the last press taken by a fish or by `claim` */
	readonly claimedAt: number;
	/** move the held fish (once per sim step) */
	step: (dt: number) => void;
	dispose: () => void;
}

/** how far (px) the point is from the fish's body, relative to the body's half width there (≤ 1 = on it); and where along it */
function bodyHit(f: Fish, x: number, y: number): { d: number; s: number } {
	const L = f.length;
	const p = f.path;
	let best = { d: Infinity, s: 0 };
	let ax = f.x;
	let ay = f.y;
	let acc = 0;
	for (let i = p.length - 2; i >= 0 && acc < L; i -= 2) {
		const bx = p[i];
		const by = p[i + 1];
		const seg = Math.hypot(bx - ax, by - ay);
		if (seg > 1e-6) {
			const u = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (seg * seg), 0, 1);
			const s = (acc + u * seg) / L;
			if (s <= 1) {
				// a fish is widest a third of the way back; the tail end is thin (but still worth a generous target)
				const half = Math.max(11, L * (0.13 - 0.08 * Math.abs(s - 0.3)));
				const d = Math.hypot(x - ax - (bx - ax) * u, y - ay - (by - ay) * u) / half;
				if (d < best.d) best = { d, s };
			}
		}
		acc += seg;
		ax = bx;
		ay = by;
	}
	return best;
}

export function createGrab(env: GrabEnv): Grab {
	const { canvas, live, rand } = env;
	let held: Fish | null = null;
	let pid = -1;
	/** the held body, head first: x, y pairs */
	const pts = new Float32Array(N * 2);
	let gi = 0;
	let seg = 0;
	const ptr = { x: 0, y: 0, vx: 0, vy: 0, t: 0 };
	let rippleAt = { x: 0, y: 0 };
	let suppressClick = false;
	let cursor0 = "";

	const local = (e: PointerEvent) => {
		const r = canvas.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
	};
	/** the fish under (x, y), nearest the surface first */
	const pick = (x: number, y: number): { f: Fish; s: number } | null => {
		let best: { f: Fish; s: number; key: number } | null = null;
		for (const f of env.fish()) {
			// (a fish on the fishing line is the egg's: it is reeled in, not dragged)
			if (f.carried || f.leap || f.departing || f.hooked || f.arrive || f.length < 20) continue;
			const h = bodyHit(f, x, y);
			if (h.d > 1) continue;
			const key = f.depth + h.d * 0.3;
			if (!best || key < best.key) best = { f, s: h.s, key };
		}
		return best;
	};

	const grab = (f: Fish, s: number, x: number, y: number) => {
		held = f;
		f.grabbed = true;
		f.nibble = null;
		f.leader = null;
		// lay the body out along its current spine, then hold it where it was pressed
		seg = f.length / (N - 1);
		const p = f.path;
		let i = p.length - 2;
		let ax = f.x;
		let ay = f.y;
		let acc = 0;
		for (let k = 0; k < N; k++) {
			const target = k * seg;
			while (i >= 0) {
				const d = Math.hypot(p[i] - ax, p[i + 1] - ay);
				if (acc + d >= target) break;
				acc += d;
				ax = p[i];
				ay = p[i + 1];
				i -= 2;
			}
			if (i >= 0) {
				const d = Math.hypot(p[i] - ax, p[i + 1] - ay) || 1;
				const u = (target - acc) / d;
				pts[k * 2] = ax + (p[i] - ax) * u;
				pts[k * 2 + 1] = ay + (p[i + 1] - ay) * u;
			} else {
				pts[k * 2] = ax - Math.cos(f.heading) * (target - acc);
				pts[k * 2 + 1] = ay - Math.sin(f.heading) * (target - acc);
			}
		}
		gi = clamp(Math.round(s * (N - 1)), 0, N - 1);
		ptr.x = x;
		ptr.y = y;
		ptr.vx = ptr.vy = 0;
		ptr.t = performance.now();
		rippleAt = { x, y };
		env.addWave(x, y, 0.35, 34, 1.4);
		env.onActive();
		cursor0 = document.documentElement.style.cursor;
		document.documentElement.style.cursor = "grabbing";
	};

	const release = () => {
		const f = held;
		if (!f) return;
		held = null;
		pid = -1;
		f.grabbed = false;
		document.documentElement.style.cursor = cursor0;
		const hx = pts[0] - pts[2];
		const hy = pts[1] - pts[3];
		f.heading = Math.atan2(hy, hx);
		f.angVel = 0;
		env.splash(pts[gi * 2], pts[gi * 2 + 1]);
		if (f.orbit) {
			// an Enten koi swims back to its slot on the ring
			f.orbit.joining = true;
			f.orbit.off = null;
			f.surface = 0;
			f.v = f.speed;
		} else {
			// a flick of the tail and it's off, the way it was facing
			startle(f, f.x - Math.cos(f.heading) * 60, f.y - Math.sin(f.heading) * 60, rand, 1.3);
			f.scatterA = f.heading + (rand() - 0.5) * 0.4;
			f.v = f.speed * 1.6;
		}
		env.onActive();
	};

	/** put the fish where the held body is: the head, a path the spine can follow, the heading */
	const writeBack = (f: Fish) => {
		f.x = pts[0];
		f.y = pts[1];
		f.heading = Math.atan2(pts[1] - pts[3], pts[0] - pts[2]);
		const path: Array<number> = [];
		// past the tail too, so nothing reads off the end of the path
		path.push(pts[(N - 1) * 2] * 2 - pts[(N - 2) * 2], pts[(N - 1) * 2 + 1] * 2 - pts[(N - 2) * 2 + 1]);
		for (let k = N - 1; k >= 1; k--) path.push(pts[k * 2], pts[k * 2 + 1]);
		f.path = path;
		f.midX = pts[Math.round(N * 0.45) * 2];
		f.midY = pts[Math.round(N * 0.45) * 2 + 1];
	};

	const step = (dt: number) => {
		const f = held;
		if (!f) return;
		if (!env.fish().includes(f)) {
			// it was removed under us (a restart): just let go
			held = null;
			pid = -1;
			document.documentElement.style.cursor = cursor0;
			return;
		}
		env.onActive();
		// the held point follows the pointer (a touch behind it, so it feels like it has weight)
		const k = 1 - Math.exp(-dt * 26);
		pts[gi * 2] += (ptr.x - pts[gi * 2]) * k;
		pts[gi * 2 + 1] += (ptr.y - pts[gi * 2 + 1]) * k;
		// the rest of the body trails from it like a rope, with a little stiffness so it straightens out
		const follow = (k0: number, k1: number, k2: number) => {
			let dx = pts[k0 * 2] - pts[k1 * 2];
			let dy = pts[k0 * 2 + 1] - pts[k1 * 2 + 1];
			if (k2 >= 0 && k2 < N) {
				const sx = pts[k1 * 2] - pts[k2 * 2];
				const sy = pts[k1 * 2 + 1] - pts[k2 * 2 + 1];
				const sl = Math.hypot(sx, sy) || 1;
				const dl = Math.hypot(dx, dy) || 1;
				const st = Math.min(1, dt * 16);
				dx = dx / dl + (sx / sl - dx / dl) * st;
				dy = dy / dl + (sy / sl - dy / dl) * st;
			}
			const l = Math.hypot(dx, dy) || 1;
			pts[k0 * 2] = pts[k1 * 2] + (dx / l) * seg;
			pts[k0 * 2 + 1] = pts[k1 * 2 + 1] + (dy / l) * seg;
		};
		for (let q = gi - 1; q >= 0; q--) follow(q, q + 1, q + 2);
		for (let q = gi + 1; q < N; q++) follow(q, q - 1, q - 2);
		// it struggles: a fast, strong tail beat (the spine's own wave), harder while it is being swung around
		const sp = Math.hypot(ptr.vx, ptr.vy);
		f.v = Math.min(sp, f.speed * 2);
		f.ampScale += (1.2 + Math.min(0.3, sp / 1200) - f.ampScale) * Math.min(1, dt * 6);
		f.beat = 3.2 + Math.min(2, sp / 400);
		f.phase += dt * Math.PI * 2 * f.beat;
		f.roll *= 0.9;
		f.depth = 0;
		f.surface = 1;
		writeBack(f);
		// dragged through the water, it leaves small rings behind
		const gx = pts[gi * 2];
		const gy = pts[gi * 2 + 1];
		if (Math.hypot(gx - rippleAt.x, gy - rippleAt.y) > 70) {
			rippleAt = { x: gx, y: gy };
			env.addWave(gx, gy, 0.22, 28, 1.2);
		}
		ptr.vx *= Math.exp(-dt * 6);
		ptr.vy *= Math.exp(-dt * 6);
	};

	// ------------------------------------------------ input
	let claimedAt = -1e9;
	const onDown = (e: PointerEvent) => {
		suppressClick = false;
		if (held) return;
		const L = live.current;
		// (blade clicks belong to the blades egg and still need `interactive`; grabbing needs only `grabbable`)
		if (!L.grabbable && !(L.interactive && env.claim)) return;
		if (e.button !== 0 || !e.isPrimary) return;
		const tgt = e.target as Element | null;
		if (tgt?.closest?.(PAGE_UI) || (tgt && looksClickable(tgt))) return;
		const { x, y, inside } = local(e);
		if (!inside) return;
		if (L.interactive && env.claim?.(x, y)) {
			claimedAt = performance.now();
			return;
		}
		if (!L.grabbable) return;
		const hit = pick(x, y);
		if (!hit) return;
		claimedAt = performance.now();
		// ours: no text selection, no focus change, no scrolling (touch)
		e.preventDefault();
		pid = e.pointerId;
		try {
			(tgt instanceof Element ? tgt : canvas).setPointerCapture(e.pointerId);
		} catch {
			/* capture is a nicety: the window listeners still see the drag */
		}
		grab(hit.f, hit.s, x, y);
	};
	const onMove = (e: PointerEvent) => {
		if (!held || e.pointerId !== pid) return;
		const { x, y } = local(e);
		const now = performance.now();
		const dtp = Math.max(8, now - ptr.t) / 1000;
		ptr.vx = (x - ptr.x) / dtp;
		ptr.vy = (y - ptr.y) / dtp;
		ptr.x = x;
		ptr.y = y;
		ptr.t = now;
		suppressClick = true;
		e.preventDefault();
	};
	const onUp = (e: PointerEvent) => {
		if (!held || e.pointerId !== pid) return;
		release();
	};
	const onCancel = () => {
		if (held) release();
	};
	// touch: once a fish is held, the page must not scroll or zoom under the finger
	const onTouch = (e: TouchEvent) => {
		if (held && e.cancelable) e.preventDefault();
	};
	// the click that ends a drag is not a click on whatever is underneath
	const onClick = (e: MouseEvent) => {
		if (!suppressClick) return;
		suppressClick = false;
		e.preventDefault();
		e.stopPropagation();
	};
	const onSelect = (e: Event) => {
		if (held) e.preventDefault();
	};
	window.addEventListener("pointerdown", onDown, { capture: true, passive: false });
	window.addEventListener("pointermove", onMove, { capture: true, passive: false });
	window.addEventListener("pointerup", onUp, { capture: true });
	window.addEventListener("pointercancel", onCancel, { capture: true });
	window.addEventListener("blur", onCancel);
	window.addEventListener("touchstart", onTouch, { capture: true, passive: false });
	window.addEventListener("touchmove", onTouch, { capture: true, passive: false });
	window.addEventListener("click", onClick, { capture: true });
	document.addEventListener("selectstart", onSelect);

	return {
		get held() {
			return held;
		},
		get claimedAt() {
			return claimedAt;
		},
		step,
		dispose: () => {
			if (held) {
				held.grabbed = false;
				held = null;
				document.documentElement.style.cursor = cursor0;
			}
			window.removeEventListener("pointerdown", onDown, { capture: true });
			window.removeEventListener("pointermove", onMove, { capture: true });
			window.removeEventListener("pointerup", onUp, { capture: true });
			window.removeEventListener("pointercancel", onCancel, { capture: true });
			window.removeEventListener("blur", onCancel);
			window.removeEventListener("touchstart", onTouch, { capture: true });
			window.removeEventListener("touchmove", onTouch, { capture: true });
			window.removeEventListener("click", onClick, { capture: true });
			document.removeEventListener("selectstart", onSelect);
		},
	};
}
