import { FIN_SWORD_AT } from "./finale.ts";
import { mulberry32 } from "./math.ts";
import { layoutPond } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/pond.ts";
import { createEntenEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/entenEgg.ts";
import { createBladesEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladesEgg.ts";
import type { BladeId } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladesEgg.ts";
import { createGrab } from "./grab.ts";
import { createFishingEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/fishingEgg.ts";
import { createFishPopulation } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/population.ts";
import { createSceneRenderer } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/sceneRenderer.ts";
import { createFishStepper } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/stepper.ts";
import { createPondLife } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/pondLife.ts";
import { createWaterSurface } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/waterSurface.ts";
import { createFrogSystem } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/frogSystem.ts";
import type { FrogSite } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/frogSystem.ts";

import { EMPTY_POND } from "./types.ts";

import type {
	Counts,
	Dragonfly,
	Bubble,
	DecorConfig,
	Petal,
	Pond,
	Ring,
	Ripple,
	SafeArea,
	FishSpecies,
	EasterEggEvent,
	AsciiSharksProps,
} from "./types.ts";
import type { Fish, Obstacle, School } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import type { MutableRefObject } from "react";

/** Samples per cell along each axis in the offscreen fields. */
/** Props that may change at runtime without restarting the sim. */
export type LiveValues = Required<
	Pick<
		AsciiSharksProps,
		| "speed"
		| "paused"
		| "interactive"
		| "grabbable"
		| "eggEndsOn"
		| "glyphs"
		| "accentColors"
		| "accentChance"
		| "gridColor"
		| "background"
		| "depth"
		| "entenSpeed"
		| "entenDirection"
		| "appearOnIdle"
		| "easterEgg"
		| "variant"
		| "water"
		| "waterIntensity"
		| "transitions"
	>
> &
	Pick<AsciiSharksProps, "entenRadius" | "bladesEgg" | "fishingEgg" | "onEasterEgg">;

export interface SimState {
	schools: Map<number, School>;
	ghosts: Array<Fish>;
	ring: number;
	fish: Array<Fish>;
	key: string;
	t: number;
}

export interface AsciiSharksEngineOptions {
	simRef: MutableRefObject<SimState | null>;
	live: MutableRefObject<LiveValues>;
	canvas: HTMLCanvasElement;
	speciesKey: string;
	cellHeight: number;
	countsKey: string;
	cellWidth: number;
	minLength: number;
	maxLength: number;
	decorKey: string;
	seed: number;
}

/** Runs the pond on `canvas` until the returned cleanup is called. */
export function startAsciiSharks(props: AsciiSharksEngineOptions): (() => void) | undefined {
	// Props
	const { canvas, live, simRef, countsKey, decorKey, speciesKey, cellWidth, cellHeight, minLength, maxLength, seed } = props;

	// opaque canvas: the tile blit paints every pixel, so no separate background clear is needed
	const ctx = canvas.getContext("2d", { alpha: false });
	if (!ctx) return;
	const rand = mulberry32(seed);
	const C = JSON.parse(countsKey) as Counts;
	const parsedDecor = JSON.parse(decorKey) as { decor: DecorConfig; safe: SafeArea } | null;
	if (!parsedDecor) return;
	const { decor: D, safe } = parsedDecor;
	const hasDecor = D.level > 0;
	const sharkSpecies = speciesKey.split(",") as Array<FishSpecies>;
	const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	const simKey = `${countsKey}|${speciesKey}|${minLength}|${maxLength}|${seed}`;

	let W = 0;
	let H = 0;
	let pond: Pond = EMPTY_POND;
	const petals: Array<Petal> = [];
	const dragonflies: Array<Dragonfly> = [];
	const current = { x: 0, y: 0 };
	const events: Array<{ x: number; y: number }> = [];
	const bubbles: Array<Bubble> = [];
	const ripples: Array<Ripple> = [];
	// ------------------------------------------------ water surface (waterSurface.ts)
	const water = createWaterSurface({
		live,
		reduceMotion,
		rand,
		cellWidth,
		cellHeight,
		fish: () => fish,
		width: () => W,
		height: () => H,
		cols: () => renderer.cols,
		rows: () => renderer.rows,
	});
	const { waves, drops, waveSim, waterLevelN, waterConfig, addWave, swayOf } = water;

	let lastActive = performance.now();
	/** the last press that wasn't taken by a blade or a fish (the blades egg ends on one) */
	let lastPress = performance.now();
	/**
	 * the last deliberate "leave" signal (a keypress, a wheel / scroll, focus moving into a field, the tab hiding).
	 * Eggs that are running end on these; pointer moves, hovers, clicks, taps and fish grabs do not end them.
	 */
	let lastLeave = performance.now();
	/** eggEndsOn="activity": the old behaviour, any activity ends a running egg */
	const legacyEnds = () => live.current.eggEndsOn === "activity";
	const lastBreak = () => (legacyEnds() ? Math.max(lastActive, lastLeave) : lastLeave);
	/** the blades phase of the blades egg: the old rule was a press on empty water (or any activity when blades aren't clickable) */
	const lastBreakBlades = (clickable: boolean) => (legacyEnds() ? Math.max(clickable ? lastPress : lastActive, lastLeave) : lastLeave);
	const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, active: false };
	const frogSystem = createFrogSystem({
		rand,
		pointer,
		dragonflies,
		ripples,
		ripplesEnabled: D.ripples,
		addWave,
		appearOnIdle: () => live.current.appearOnIdle,
		pond: () => pond,
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: () => lastActive,
		sway: swayOf,
	});
	const { frogs, flies } = frogSystem;
	let obstacles: Array<Obstacle> = [];

	// ------------------------------------------------ the fish, and the Enten ring (fishPopulation.ts)
	const population = createFishPopulation({ rand, live, C, sharkSpecies, minLength, maxLength, width: () => W, height: () => H });
	const { fish, ghosts, schools, orbitGeom, orbitPoint, entenLength, respace, sendAway } = population;

	const resize = () => {
		const r = canvas.getBoundingClientRect();
		W = Math.max(1, r.width);
		H = Math.max(1, r.height);
		renderer.resize(W, H);
		if (!fish.length && !ghosts.length) {
			const prev = simRef.current;
			if (prev && (prev.key === simKey || live.current.transitions !== false)) {
				// keep the fish that are already swimming (decoration changes, or a smooth config change)
				population.restore(prev);
				// carry on the clock (and the ring's angle, in restore), so nothing jumps
				t = prev.t;
				population.settleLeftovers();
				if (prev.key !== simKey) population.reconcile();
				simRef.current = { key: simKey, fish, ghosts, schools, t, ring: population.ringAngle };
			} else {
				population.makeFishes();
				simRef.current = { key: simKey, fish, ghosts, schools, t, ring: population.ringAngle };
			}
		}
		const ring: Ring | null = C.enten ? { ...orbitGeom(), pad: entenLength() * 0.16 + 24 } : null;
		pond = hasDecor ? layoutPond(seed, W, H, safe, D, ring) : EMPTY_POND;
		petals.length = 0;
		dragonflies.length = 0;
		if (hasDecor && D.dragonflies && pond.level >= 2)
			for (let k = 0; k < pond.level - 1; k++)
				dragonflies.push({ x: rand() * W, y: rand() * H * 0.3, tx: rand() * W, ty: rand() * H, heading: 0, rest: 0, phase: rand() * 10 });
		// fish slide around rocks and (loosely) lily pads
		obstacles = [
			...pond.rocks.map((r) => ({ x: r.x, y: r.y, r: Math.max(r.rx, r.ry), firm: 0.8 })),
			...pond.lilies.map((l) => ({ x: l.x, y: l.y, r: l.r, firm: 0.45, pad: true })),
		];
		bubbles.length = 0;
		ripples.length = 0;
		// frogs sit on bigger lily pads (beside the flower) and on the larger rocks
		const sites: Array<FrogSite> = [];
		for (const l of pond.lilies) {
			if (l.r < 15) continue;
			const a = l.flower ? Math.atan2(-l.flower.dy, -l.flower.dx) : l.rot + Math.PI;
			const o = l.flower ? l.r * 0.42 : l.r * 0.12;
			sites.push({ x: l.x + Math.cos(a) * o, y: l.y + Math.sin(a) * o, lily: l });
		}
		for (const r of pond.rocks) if (Math.max(r.rx, r.ry) >= 13) sites.push({ x: r.x, y: r.y - r.ry * 0.15, lily: null });
		// on screen, and never two spots so close that two frogs would overlap
		frogSystem.reset(
			sites.filter(
				(p, k) => p.x > 20 && p.y > 20 && p.x < W - 20 && p.y < H - 20 && sites.slice(0, k).every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 60),
			),
		);
	};

	// ------------------------------------------------ simulation step
	let raf = 0;
	let last = performance.now();
	let t = 0;
	const pondLife = createPondLife({
		rand,
		D,
		safe,
		petals,
		dragonflies,
		bubbles,
		ripples,
		events,
		current,
		addWave,
		pond: () => pond,
		width: () => W,
		height: () => H,
		time: () => t,
	});

	// ------------------------------------------------ Enten easter egg: a green pheasant takes a koi (entenEgg.ts)
	const notify = (e: EasterEggEvent) => {
		try {
			live.current.onEasterEgg?.(e);
		} catch {
			/* a throwing callback must not stop the animation */
		}
	};
	const egg = createEntenEgg({
		rand,
		live,
		C,
		reduceMotion,
		ripples,
		bubbles,
		ripplesEnabled: hasDecor && D.ripples,
		addWave,
		notify,
		orbitGeom,
		orbitPoint,
		entenLength,
		respace,
		sendAway,
		ringAngle: () => population.ringAngle,
		originals: () => population.originals,
		setOriginals: (list) => (population.originals = list),
		sword: () => renderer.sword,
		fish: () => fish,
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: () => lastActive,
		lastBreak,
	});

	// ------------------------------------------------ the blades egg: rainbow fish, then the five blades (bladesEgg.ts)
	const blades = createBladesEgg({
		rand,
		live,
		C,
		reduceMotion,
		cellHeight,
		addWave,
		notify,
		sendAway,
		fish: () => fish,
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: () => lastActive,
		lastBreak,
		lastBreakBlades,
		busy: () => fishing.phase !== "off",
	});

	// ------------------------------------------------ the fishing egg: a line cast in, fish caught, sakura (fishingEgg.ts)
	const fishing = createFishingEgg({
		rand,
		live,
		C,
		reduceMotion,
		addWave,
		splash: (x, y) => splash(x, y),
		notify,
		fish: () => fish,
		spawn: (sp) => population.spawn(sp, false, false)[0],
		reconcile: () => population.reconcile(),
		busy: () => blades.phase !== "off",
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: () => lastActive,
		lastBreak,
	});

	// ------------------------------------------------ moving the fish (fishStepper.ts)
	const fishStepper = createFishStepper({
		rand,
		live,
		C,
		population,
		sharkSpecies,
		pointer,
		current,
		events,
		pond: () => pond,
		obstacles: () => obstacles,
		stepLeap: egg.stepLeap,
		stepGuest: blades.stepGuest,
		width: () => W,
		height: () => H,
		time: () => t,
	});

	// ------------------------------------------------ drawing (sceneRenderer.ts)
	const renderer = createSceneRenderer({
		canvas,
		ctx,
		live,
		cellWidth,
		cellHeight,
		safe,
		hasDecor,
		reduceMotion,
		population,
		frogSystem,
		water,
		egg,
		blades,
		fishing,
		petals,
		dragonflies,
		bubbles,
		ripples,
		pond: () => pond,
		width: () => W,
		height: () => H,
	});

	// ------------------------------------------------ picking fish up (grab.ts)
	/** a fish dropped back in: a ring and a few droplets */
	const splash = (x: number, y: number) => {
		addWave(x, y, 0.9, 44, 2.4);
		if (reduceMotion.matches) return;
		const n = 3 + Math.floor(rand() * 2);
		for (let k = 0; k < n && drops.length < 16; k++) {
			const a = rand() * Math.PI * 2;
			const v = 40 + rand() * 40;
			drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, z: 0, vz: 120 + rand() * 60 });
		}
	};
	/** a press on a nailed blade plays its effect (and may theme the pond) instead of grabbing a fish */
	const claimBlade = (x: number, y: number) => {
		const id = blades.bladeAt(x, y);
		if (!id) return false;
		blades.click(id);
		return true;
	};
	const grab = createGrab({
		canvas,
		live,
		rand,
		fish: () => fish,
		addWave,
		splash,
		onActive: () => (lastActive = performance.now()),
		claim: claimBlade,
	});

	const step = (dt: number, speedMul: number) => {
		t += dt;
		// the current slowly turns and changes strength
		current.x = 5 * Math.cos(t * 0.021) + 2 * Math.sin(t * 0.057);
		current.y = 3.5 * Math.sin(t * 0.017 + 1);
		events.length = 0;
		fishStepper.prepare(dt, speedMul);
		if (C.enten) egg.step(dt, speedMul);
		else {
			blades.step(dt, speedMul);
			fishing.step(dt, speedMul);
		}
		grab.step(dt);
		fishStepper.stepAll(dt, speedMul);
		if (pointer.active) {
			pointer.vx *= Math.exp(-dt * 8);
			pointer.vy *= Math.exp(-dt * 8);
		}
		if (simRef.current) {
			simRef.current.fish = fish;
			simRef.current.ghosts = ghosts;
			simRef.current.schools = schools;
			simRef.current.t = t;
			simRef.current.ring = population.ringAngle;
		}
		pondLife.step(dt);
		frogSystem.step(dt);
		water.step(dt);
		for (let k = ripples.length - 1; k >= 0; k--) {
			ripples[k].age += dt;
			if (ripples[k].age > 3.2) ripples.splice(k, 1);
		}
	};
	const frame = (now: number) => {
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;
		const L = live.current;
		if (!L.paused && !reduceMotion.matches) {
			// fixed-size substeps keep the steering stable at any frame rate
			const n = Math.ceil(dt / (1 / 60) - 1e-6) || 1;
			for (let k = 0; k < n; k++) step(dt / n, L.speed);
			// the wake fades once a frame, not once per substep
			renderer.decayTrail(dt);
			renderer.render(t);
		}
		raf = requestAnimationFrame(frame);
	};

	resize();
	// test hook for headless recordings: read-only access to the live simulation
	const dbg = (window as unknown as { __ASCII_SHARKS_DEBUG__?: Record<string, unknown> }).__ASCII_SHARKS_DEBUG__;
	if (dbg)
		Object.assign(dbg, {
			fish: () => fish,
			pond: () => pond,
			size: () => [W, H],
			frogs: () => frogs,
			flies: () => flies,
			waves: () => waves,
			height: () => [waveSim.height, waveSim.cols, waveSim.rows],
			drops: () => drops,
			petals: () => petals,
			dragonflies: () => dragonflies,
			bird: () => egg.bird,
			egg: egg.forceEgg,
			nearDecor: () => renderer.nearDecor,
			finale: () => {
				if (C.enten && !egg.finaleDone) egg.startFinale();
			},
			taken: () => egg.takenCount,
			entenState: () => ({
				finT: Math.round(egg.finT * 10) / 10,
				finVis: Math.round(egg.finVis * 100) / 100,
				finaleDone: egg.finaleDone,
				taken: egg.takenCount,
				bird: egg.bird ? egg.bird.state : null,
				perch: egg.perch ? egg.perch.state : null,
				ring: fish.filter((f) => f.orbit).length,
				joining: fish.filter((f) => f.orbit?.joining).length,
			}),
			sword: () => {
				if (!C.enten) return;
				if (!egg.finaleDone) egg.startFinale();
				egg.finT = Math.max(egg.finT, FIN_SWORD_AT - 0.3);
			},
			perch: () => egg.perch,
			held: () => grab.held,
			rainbow: blades.forceRainbow,
			blades: blades.forceBlades,
			lightning: blades.strike,
			bladesState: () => ({
				phase: blades.phase,
				bladeT: blades.bladeT,
				vis: blades.vis,
				strikes: blades.strikes,
				rainbow: fish.filter((f) => f.rainbow).length,
				circling: fish.filter((f) => f.rainbow?.circling).length,
				perchers: blades.perchers.map((p) => [p.kind, p.b.state]),
				theme: blades.theme,
				themeW: { ...blades.themeW },
				effects: blades.effects.map((e) => e.id),
				slots: blades
					.slots()
					.map((sl) => ({
						id: sl.id,
						ex: Math.round(sl.ex),
						ey: Math.round(sl.ey),
						cx: Math.round(sl.cx),
						cy: Math.round(sl.cy),
						L: Math.round(sl.L),
					})),
			}),
			/** a blade's click effect now (as if clicked; three in a row on one blade theme the pond) */
			bladeClick: (id: BladeId) => blades.click(id),
			/** theme the pond after a blade now (null clears it); needs the blades egg running */
			bladeTheme: (id: BladeId | null) => blades.setTheme(id),
			/** which blade (if any) a click at (x, y) would hit */
			bladeAt: (x: number, y: number) => blades.bladeAt(x, y),
			/** start the fishing egg now */
			fishing: fishing.force,
			fishingState: () => ({
				phase: fishing.phase,
				catches: fishing.catches,
				hooked: fishing.hooked ? [fishing.hooked.species, fishing.hooked.hooked?.stage] : null,
				bobber: { x: Math.round(fishing.bobber.x), y: Math.round(fishing.bobber.y), z: Math.round(fishing.bobber.z) },
				petals: fishing.petals.length,
				fish: fish.length,
			}),
			/** sakura petals now (fishing egg running) */
			sakura: fishing.sakura,
			leaps: () => fish.filter((f) => f.leapKoi).map((f) => [Math.round(f.x), Math.round(f.y), f.leap ? 1 : 0]),
		});
	// reduced motion: let the scene settle for a moment, then show one still frame
	if (reduceMotion.matches) {
		for (let k = 0; k < 90; k++) step(1 / 30, 1);
		renderer.clearTrail();
	}
	renderer.render(t);
	raf = requestAnimationFrame(frame);

	const ro = new ResizeObserver(() => {
		resize();
		renderer.render(t);
	});
	ro.observe(canvas);
	const onMove = (e: PointerEvent) => {
		const r = canvas.getBoundingClientRect();
		const x = e.clientX - r.left;
		const y = e.clientY - r.top;
		const now = performance.now();
		const dtp = Math.max(8, now - pointer.t) / 1000;
		if (pointer.active) {
			pointer.vx = (x - pointer.x) / dtp;
			pointer.vy = (y - pointer.y) / dtp;
		}
		pointer.x = x;
		pointer.y = y;
		pointer.t = now;
		pointer.active = true;
	};
	const onLeave = () => (pointer.active = false);
	// any activity sends the frogs away and restarts the idle timer
	const onActive = () => (lastActive = performance.now());
	// a press (not one a blade or a fish took: grab's listener runs first and stamps those) or a key, wheel or scroll
	const onPress = () => {
		const now = performance.now();
		if (now - grab.claimedAt > 40) lastPress = now;
	};
	// ripples: a click always rings the water; a moving pointer does too when lively (or water.pointer) and interactive
	let lastRipple = { x: -1e9, y: -1e9 };
	const onDown = (e: PointerEvent) => {
		const r = canvas.getBoundingClientRect();
		const x = e.clientX - r.left;
		const y = e.clientY - r.top;
		const lvC = waterLevelN();
		addWave(x, y, lvC ? 0.75 : 1, 44, 2.6);
		if (lvC === 2 && waterConfig()?.ripples && !reduceMotion.matches) {
			// high: two or three small droplets that drip back in with their own tiny rings
			const n = 2 + Math.floor(rand() * 2);
			for (let k = 0; k < n && drops.length < 12; k++) {
				const a = rand() * Math.PI * 2;
				const v = 35 + rand() * 35;
				drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, z: 0, vz: 110 + rand() * 50 });
			}
		}
	};
	const onMoveRipple = (e: PointerEvent) => {
		const wcfg = waterConfig();
		if (!wcfg?.pointer || !live.current.interactive) return;
		const r = canvas.getBoundingClientRect();
		const x = e.clientX - r.left;
		const y = e.clientY - r.top;
		const lvP = waterLevelN();
		if (Math.hypot(x - lastRipple.x, y - lastRipple.y) < (lvP ? 140 : 90)) return;
		lastRipple = { x, y };
		addWave(x, y, lvP ? 0.3 : 0.4, 30, 1.6);
	};
	window.addEventListener("pointerdown", onDown, { passive: true });
	window.addEventListener("pointermove", onMoveRipple, { passive: true });
	const activity = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
	for (const ev of activity) window.addEventListener(ev, onActive, { passive: true, capture: true });
	window.addEventListener("scroll", onActive, { passive: true, capture: true });
	const presses = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
	for (const ev of presses) window.addEventListener(ev, onPress, { passive: true, capture: true });
	window.addEventListener("scroll", onPress, { passive: true, capture: true });
	// the deliberate leave signals: typing, scrolling, a field taking focus, the tab hiding
	const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "ScrollLock", "Fn", "OS"]);
	const onLeaveKey = (e: KeyboardEvent) => {
		if (!MODIFIERS.has(e.key)) lastLeave = performance.now();
	};
	const onLeaveScroll = () => (lastLeave = performance.now());
	const onFocusIn = (e: FocusEvent) => {
		const el = e.target;
		if (el instanceof HTMLElement && (el.isContentEditable || el.matches("input,textarea,select"))) lastLeave = performance.now();
	};
	const onVisibility = () => {
		if (document.visibilityState === "hidden") lastLeave = performance.now();
	};
	window.addEventListener("keydown", onLeaveKey, { passive: true, capture: true });
	window.addEventListener("wheel", onLeaveScroll, { passive: true, capture: true });
	window.addEventListener("scroll", onLeaveScroll, { passive: true, capture: true });
	window.addEventListener("focusin", onFocusIn, { capture: true });
	document.addEventListener("visibilitychange", onVisibility);
	window.addEventListener("pointermove", onMove, { passive: true });
	document.addEventListener("pointerleave", onLeave);
	let disposed = false;
	// fonts may arrive after the first paint: re-render the atlas (but never onto a canvas a newer run already owns)
	document.fonts?.ready.then(() => {
		if (disposed) return;
		renderer.buildAtlas(true);
		renderer.render(t);
	});

	return () => {
		disposed = true;
		cancelAnimationFrame(raf);
		grab.dispose();
		ro.disconnect();
		window.removeEventListener("pointermove", onMove);
		for (const ev of activity) window.removeEventListener(ev, onActive, { capture: true });
		window.removeEventListener("pointerdown", onDown);
		window.removeEventListener("pointermove", onMoveRipple);
		window.removeEventListener("scroll", onActive, { capture: true });
		for (const ev of presses) window.removeEventListener(ev, onPress, { capture: true });
		window.removeEventListener("scroll", onPress, { capture: true });
		window.removeEventListener("keydown", onLeaveKey, { capture: true });
		window.removeEventListener("wheel", onLeaveScroll, { capture: true });
		window.removeEventListener("scroll", onLeaveScroll, { capture: true });
		window.removeEventListener("focusin", onFocusIn, { capture: true });
		document.removeEventListener("visibilitychange", onVisibility);
		document.removeEventListener("pointerleave", onLeave);
	};
}
