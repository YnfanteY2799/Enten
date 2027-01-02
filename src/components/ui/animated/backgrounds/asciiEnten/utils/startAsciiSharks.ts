import { isShellSettling, onShellSettled } from "@/components/ui/sidebar/utils/shellSettling.ts";
import { FIN_SWORD_AT } from "./eggs/eggs.ts";
import { mulberry32 } from "./math.ts";
import { layoutPond } from "./pond/pond.ts";
import { createEntenEgg } from "./eggs/entenEgg.ts";
import { createBladesEgg, type BladeId } from "./blades/bladesEgg.ts";
import { createGrab } from "./grab.ts";
import { placement, startle } from "./fish/sim.ts";
import { createSmallEgg, type SmallCarry } from "./eggs/smallEgg.ts";
import { createFishingEgg } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/fishingEgg.ts";
import { createFishPopulation } from "./fish/population.ts";
import { createSceneRenderer } from "./scene/sceneRenderer.ts";
import { createScheme } from "./scene/scheme.ts";
import { createFishStepper } from "./fish/stepper.ts";
import { createPondLife } from "./pond/pondLife.ts";
import { createWaterSurface } from "./pond/waterSurface.ts";
import { createFrogSystem, type FrogSite } from "./pond/frogSystem.ts";
import {
	EMPTY_POND,
	type Counts,
	type Dragonfly,
	type Bubble,
	type DecorConfig,
	type Petal,
	type Pond,
	type Ring,
	type Ripple,
	type SafeArea,
	type FishSpecies,
	type EasterEggEvent,
	type AsciiSharksProps,
	type AsciiSharksVariant,
} from "./types.ts";

import type { Fish, Obstacle, School } from "./fish/types.ts";
import type { MutableRefObject } from "react";
import { createRenewal, resolveRenewable } from "./renewal.ts";
import { createIntro, REPLAY_EVENT, type IntroState } from "@/components/ui/animated/backgrounds/asciiEnten/utils/intro/intro.ts";
import type { ProgressLive } from "./presets.ts";

/** `fps`: for this long after the pointer moved over the pond, every frame is drawn. */
const TOUCHED_MS = 1500;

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
		| "colorScheme"
		| "depth"
		| "entenSpeed"
		| "entenDirection"
		| "appearOnIdle"
		| "easterEgg"
		| "water"
		| "waterIntensity"
		| "transitions"
	>
> &
	Pick<
		AsciiSharksProps,
		| "background"
		| "backgroundLight"
		| "appColors"
		| "entenRadius"
		| "bladesEgg"
		| "fishingEgg"
		| "smallEgg"
		| "renewable"
		| "onEasterEgg"
		| "introAnimation"
		| "fps"
	> & {
		/** the variant being shown (for variant="progressive": the current stage) */
		variant: AsciiSharksVariant;
		/** variant="progressive": where the pond is and how to move it on */
		progress?: ProgressLive;
	};

export interface SimState {
	/** the opening animation's state (kept across the engine being rebuilt, so it never plays twice) */
	intro?: IntroState;
	/** the small egg's tornado, carried over to the engine that replaces this one when the stage changes */
	rain?: SmallCarry;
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
	/**
	 * the last time the pointer came into the pond (it moved over the page after being away or still, or a tap that
	 * was not a fish grab). Without `interactive` the page is not "playing" with the pond, so this ends a running egg
	 * (and restarts its idle cycle); with `interactive` it is ignored (see `lastLeave`).
	 */
	let lastEnter = -1e9;
	/** the last time a fish was in hand: the pointer moves of a grab (and just after) are not an "enter" */
	let lastGrabSeen = -1e9;
	/** eggEndsOn="activity": the old behaviour, any activity ends a running egg */
	const legacyEnds = () => live.current.eggEndsOn === "activity";
	const enterEnds = () => (live.current.interactive ? 0 : lastEnter);
	const lastBreak = () => Math.max(legacyEnds() ? Math.max(lastActive, lastLeave) : lastLeave, enterEnds());
	/** the blades phase of the blades egg: the old rule was a press on empty water (or any activity when blades aren't clickable) */
	const lastBreakBlades = (clickable: boolean) => Math.max(legacyEnds() ? Math.max(clickable ? lastPress : lastActive, lastLeave) : lastLeave, enterEnds());
	const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, active: false };
	/** the opening animation brings the frogs in last; any activity after it started cancels that */
	const frogHold = { on: false, broken: false };
	const frogSystem = createFrogSystem({
		hold: () => frogHold.on && !frogHold.broken,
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

	// ------------------------------------------------ the opening animation (intro.ts)
	const scheme = createScheme(canvas, live);
	const intro = createIntro({
		rand,
		live,
		reduceMotion,
		light: () => scheme.isLight(),
		fish: () => fish,
		width: () => W,
		height: () => H,
		orbitGeom,
		orbitPoint,
		entenSlot: population.entenSlot,
		time: () => t,
		addWave,
		onFrogs: () => {
			frogHold.on = true;
			frogSystem.kick();
		},
		onEnd: () => {
			const o = live.current.introAnimation;
			try {
				if (o && typeof o === "object") o.onIntroEnd?.();
			} catch {
				/* a throwing callback must not stop the animation */
			}
		},
	});
	/** the eggs' idle clocks: running while the intro plays, and counting from its end */
	const eggActive = () => (intro.active ? performance.now() : Math.max(lastActive, intro.state.wallEnd));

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
				if (prev.key !== simKey) {
					// a tornado over the pond (variant="progressive", small → medium): the new fish come out of it
					const had = prev.rain ? new Set(fish) : null;
					population.reconcile();
					if (had && prev.rain)
						small.adopt(
							prev.rain,
							fish.filter((f) => !had.has(f)),
						);
				}
				// a rebuilt engine carries on the opening animation (StrictMode, decorations); a config change ends it
				if (prev.intro) {
					intro.adopt(prev.intro);
					if (prev.key !== simKey) intro.abort();
				}
				simRef.current = { key: simKey, fish, ghosts, schools, t, ring: population.ringAngle, intro: intro.state };
			} else {
				population.makeFishes();
				// the opening animation plays for a fresh mount only (a variant change with transitions off is not one)
				if (!prev) intro.begin();
				simRef.current = { key: simKey, fish, ghosts, schools, t, ring: population.ringAngle, intro: intro.state };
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
			sites.filter((p, k) => p.x > 20 && p.y > 20 && p.x < W - 20 && p.y < H - 20 && sites.slice(0, k).every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 60)),
		);
	};

	// ------------------------------------------------ simulation step
	let raf = 0;
	let last = performance.now();
	/** `fps`: the number of the step that was drawn last. */
	let drawn = -1;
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
	/** variant="progressive": the Enten finale has been shown this long (sim s) before a looping pond starts over; −1 = not waiting */
	let loopAt = -1;
	const FINALE_HOLD = 14;
	const notify = (e: EasterEggEvent) => {
		const P = live.current.progress;
		try {
			live.current.onEasterEgg?.(P ? { ...e, stage: P.stage } : e);
		} catch {
			/* a throwing callback must not stop the animation */
		}
		if (!P) return;
		if (e.egg === "enten-finale") {
			// the last stage: with `loop` the finale plays a while, then the pond starts over from small
			if (e.active) loopAt = P.loop ? t + FINALE_HOLD : -1;
			else {
				loopAt = -1;
				if (P.resetOnActivity) P.advance("small");
			}
		} else if (!e.active && P.resetOnActivity && P.stage !== "small") P.advance("small");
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
		lastActive: eggActive,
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
		lastActive: eggActive,
		lastBreak,
		lastBreakBlades,
		busy: () => fishing.phase !== "off" || small.phase !== "off",
		ringTarget: orbitGeom,
	});

	// ------------------------------------------------ the fishing egg: a line cast in, fish caught, sakura (fishingEgg.ts)
	// ------------------------------------------------ renewable (renewal.ts)
	const renewal = createRenewal({
		rand,
		C,
		config: () => resolveRenewable(live.current.renewable),
		fish: () => fish,
		leave: (f) => population.leaveByEdge(f),
		spawn: (sp) => population.spawn(sp, false, false)[0],
		width: () => W,
		height: () => H,
		busy: () =>
			intro.active || blades.phase !== "off" || fishing.phase !== "off" || small.phase !== "off" || (C.enten && (!!egg.bird || !!egg.perch || egg.finaleDone)),
	});
	const fishing = createFishingEgg({
		rand,
		room: () => renewal.cap() + 2 - renewal.count(),
		live,
		C,
		reduceMotion,
		addWave,
		splash: (x, y) => splash(x, y),
		notify,
		fish: () => fish,
		spawn: (sp) => population.spawn(sp, false, false)[0],
		reconcile: () => population.reconcile(),
		busy: () => blades.phase !== "off" || small.phase !== "off",
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: eggActive,
		lastBreak,
	});

	// ------------------------------------------------ the small variant's egg: one shark, one koi (smallEgg.ts)
	const small = createSmallEgg({
		rand,
		live,
		reduceMotion,
		addWave,
		notify,
		fish: () => fish,
		startle: (f, x, y) => startle(f, x, y, rand, 1.2),
		// a fish of the next stage comes out of the tornado's foot: it spins out to a place in the pond
		emerge: (f, x, y, delay, dur) => {
			const home = placement(rand, W, H, 0, true);
			f.arrive = {
				sx: x,
				sy: y,
				cx: 0,
				cy: 0,
				hx: home.x,
				hy: home.y,
				a: 0.15,
				spin: (rand() < 0.5 ? -1 : 1) * (2 + rand() * 1.4),
				dir: 1,
				wake: 0.2,
				entered: true,
				live: false,
				hide: true,
				follow: false,
				bend: 0,
				t: -delay,
				dur,
				kind: "twister",
			};
			f.x = -W * 4;
			f.y = -H * 4;
		},
		width: () => W,
		height: () => H,
		time: () => t,
		lastActive: eggActive,
		lastBreak,
		busy: () => blades.phase !== "off" || fishing.phase !== "off",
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
		addWave,
		width: () => W,
		height: () => H,
		time: () => t,
	});

	// ------------------------------------------------ drawing (sceneRenderer.ts)
	const renderer = createSceneRenderer({
		canvas,
		ctx,
		live,
		scheme,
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
		small,
		fishing,
		petals,
		dragonflies,
		bubbles,
		ripples,
		introView: intro.view,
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
		onActive: () => {
			lastActive = performance.now();
			if (intro.active || frogHold.on) frogHold.broken = true;
		},
		claim: claimBlade,
	});

	let introFrozen = false;
	const step = (dt: number, speedMul: number) => {
		t += dt;
		if (!introFrozen) intro.step(dt);
		// the current slowly turns and changes strength
		current.x = 5 * Math.cos(t * 0.021) + 2 * Math.sin(t * 0.057);
		current.y = 3.5 * Math.sin(t * 0.017 + 1);
		events.length = 0;
		fishStepper.prepare(dt, speedMul);
		if (C.enten) egg.step(dt, speedMul);
		else {
			blades.step(dt, speedMul);
			fishing.step(dt, speedMul);
			small.step(dt, speedMul);
		}
		if (loopAt >= 0 && t >= loopAt) {
			loopAt = -1;
			live.current.progress?.advance();
		}
		if (grab.held) lastGrabSeen = performance.now();
		grab.step(dt);
		fishStepper.stepAll(dt, speedMul);
		renewal.step(dt);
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
			simRef.current.intro = intro.state;
			simRef.current.rain = small.carry();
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
		// A pond frame costs most of a display frame, so it holds still for the moment the sidebar moves the page.
		if (isShellSettling()) {
			last = now;
			raf = requestAnimationFrame(frame);
			return;
		}
		const L = live.current;
		// With `fps`, frames are left out while nobody touches the pond. The steps below are of a fixed size, so it swims the same.
		// By the number of the step, not by the time since the last one: what else on the page moves at this rate does so on the
		// same frames, and the window is put together once for all of it.
		if (L.fps && !grab.held && now - pointer.t > TOUCHED_MS) {
			const beat = Math.floor((now * L.fps) / 1000);
			if (beat === drawn) {
				raf = requestAnimationFrame(frame);
				return;
			}
			drawn = beat;
		}
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;
		const fading = scheme.step(dt);
		if (!L.paused && !reduceMotion.matches) {
			// fixed-size substeps keep the steering stable at any frame rate
			const n = Math.ceil(dt / (1 / 60) - 1e-6) || 1;
			for (let k = 0; k < n; k++) step(dt / n, L.speed);
			// the wake fades once a frame, not once per substep
			renderer.decayTrail(dt);
			renderer.render(t);
		} else if (!L.paused && intro.active) {
			// reduced motion: the still pond fades in
			intro.step(dt);
			renderer.render(t);
		} else if (fading) {
			// paused or reduced motion: the still pond only repaints for a change of colour scheme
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
				ascendT: blades.ascendT,
				fade: blades.fade,
				perchers: blades.perchers.map((p) => [p.kind, p.b.state]),
				theme: blades.theme,
				themeW: { ...blades.themeW },
				effects: blades.effects.map((e) => e.id),
				slots: blades
					.slots()
					.map((sl) => ({ id: sl.id, ex: Math.round(sl.ex), ey: Math.round(sl.ey), cx: Math.round(sl.cx), cy: Math.round(sl.cy), L: Math.round(sl.L) })),
			}),
			/** a blade's click effect now (as if clicked; three in a row on one blade theme the pond) */
			bladeClick: (id: BladeId) => blades.click(id),
			/** theme the pond after a blade now (null clears it); needs the blades egg running */
			bladeTheme: (id: BladeId | null) => blades.setTheme(id),
			/** which blade (if any) a click at (x, y) would hit */
			bladeAt: (x: number, y: number) => blades.bladeAt(x, y),
			/** start the small egg now */
			small: small.force,
			/** the small egg's rain: drops / impacts on screen, strikes so far, the bolt, the flash, the tornado, the fish still hidden or coming out of it */
			smallState: () => ({
				phase: small.phase,
				rainK: small.rainK,
				drops: small.drops.length,
				impacts: small.impacts.length,
				strikes: small.strikes,
				bolt: !!small.bolt,
				flash: small.flash,
				tornado: small.tornado ? { x: small.tornado.x, y: small.tornado.y, age: small.tornado.age } : null,
				emerging: fish.filter((f) => f.arrive?.kind === "twister").length,
				fish: fish.length,
				ghosts: ghosts.length,
			}),
			/** the small egg: strike now (while it rains) */
			smallStrike: small.strike,
			/** variant="progressive": the stage; move on (or to a stage) now */
			progressState: () => {
				const P = live.current.progress;
				return P ? { stage: P.stage, idleMs: P.idleMs, loop: P.loop, resetOnActivity: P.resetOnActivity } : null;
			},
			advance: (to?: "small" | "medium" | "full" | "enten") => live.current.progress?.advance(to),
			/** start the fishing egg now */
			fishing: fishing.force,
			fishingState: () => ({
				phase: fishing.phase,
				catches: fishing.catches,
				snap: fishing.snap,
				hooked: fishing.hooked ? [fishing.hooked.species, fishing.hooked.hooked?.stage] : null,
				bobber: { x: Math.round(fishing.bobber.x), y: Math.round(fishing.bobber.y), z: Math.round(fishing.bobber.z) },
				petals: fishing.petals.length,
				fish: fish.length,
			}),
			/** sakura petals now (fishing egg running) */
			sakura: fishing.sakura,
			/** play the opening animation again now */
			replayIntro: () => intro.begin(),
			/** renewable: loose fish on screen, the cap, those leaving, replacements owed, swaps done */
			renewalState: () => renewal.state(),
			/** the colour scheme being shown: target, fade position (0 dark … 1 light), backgrounds */
			schemeState: () => ({ target: scheme.target(), k: scheme.k(), bg: scheme.bg(), bgDark: scheme.bgDark(), bgLight: scheme.bgLight() }),
			introState: () => ({ ...intro.state, view: { ...intro.view, overlay: !!intro.view.overlay }, arriving: fish.filter((f) => f.arrive).length }),
			leaps: () => fish.filter((f) => f.leapKoi).map((f) => [Math.round(f.x), Math.round(f.y), f.leap ? 1 : 0]),
		});
	// reduced motion: let the scene settle for a moment, then show one still frame
	if (reduceMotion.matches) {
		introFrozen = true;
		for (let k = 0; k < 90; k++) step(1 / 30, 1);
		introFrozen = false;
		renderer.clearTrail();
	}
	renderer.render(t);
	raf = requestAnimationFrame(frame);

	// A sidebar toggle resizes the page every frame. Rebuilding the fields each time costs more than the toggle
	// itself, so the last picture stretches with the page and the rebuild waits until it settles.
	const onResize = () => {
		if (isShellSettling()) return;
		resize();
		renderer.render(t);
	};
	const ro = new ResizeObserver(onResize);
	const offSettled = onShellSettled(onResize);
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
	// without `interactive`: the pointer coming into the pond (moving over the page) ends a running egg
	let enterX = -1e9;
	let enterY = -1e9;
	const onEnter = (e: PointerEvent) => {
		const now = performance.now();
		if (grab.held) lastGrabSeen = now;
		if (live.current.interactive || now - lastGrabSeen < 400) return;
		if (e.type === "pointerdown") {
			// a tap (touch) is a hover too; a press that took a fish or a blade is not
			if (now - grab.claimedAt > 40) lastEnter = now;
			return;
		}
		if (Math.hypot(e.clientX - enterX, e.clientY - enterY) < 3) return;
		enterX = e.clientX;
		enterY = e.clientY;
		lastEnter = now;
	};
	// any activity sends the frogs away and restarts the idle timer
	const onActive = () => {
		lastActive = performance.now();
		if (intro.active || frogHold.on) frogHold.broken = true;
	};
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
	window.addEventListener("pointermove", onEnter, { passive: true, capture: true });
	window.addEventListener("pointerdown", onEnter, { passive: true });
	window.addEventListener("keydown", onLeaveKey, { passive: true, capture: true });
	window.addEventListener("wheel", onLeaveScroll, { passive: true, capture: true });
	window.addEventListener("scroll", onLeaveScroll, { passive: true, capture: true });
	window.addEventListener("focusin", onFocusIn, { capture: true });
	document.addEventListener("visibilitychange", onVisibility);
	window.addEventListener("pointermove", onMove, { passive: true });
	document.addEventListener("pointerleave", onLeave);
	const onReplay = () => {
		// not in the middle of an egg or while a fish is in hand
		if (grab.held || blades.phase !== "off" || fishing.phase !== "off" || (C.enten && (egg.bird || egg.perch || egg.finaleDone))) return;
		intro.begin();
		if (reduceMotion.matches) renderer.render(t);
	};
	window.addEventListener(REPLAY_EVENT, onReplay);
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
		scheme.dispose();
		grab.dispose();
		ro.disconnect();
		offSettled();
		window.removeEventListener(REPLAY_EVENT, onReplay);
		window.removeEventListener("pointermove", onMove);
		for (const ev of activity) window.removeEventListener(ev, onActive, { capture: true });
		window.removeEventListener("pointerdown", onDown);
		window.removeEventListener("pointermove", onMoveRipple);
		window.removeEventListener("scroll", onActive, { capture: true });
		for (const ev of presses) window.removeEventListener(ev, onPress, { capture: true });
		window.removeEventListener("scroll", onPress, { capture: true });
		window.removeEventListener("pointermove", onEnter, { capture: true });
		window.removeEventListener("pointerdown", onEnter);
		window.removeEventListener("keydown", onLeaveKey, { capture: true });
		window.removeEventListener("wheel", onLeaveScroll, { capture: true });
		window.removeEventListener("scroll", onLeaveScroll, { capture: true });
		window.removeEventListener("focusin", onFocusIn, { capture: true });
		document.removeEventListener("visibilitychange", onVisibility);
		document.removeEventListener("pointerleave", onLeave);
	};
}
