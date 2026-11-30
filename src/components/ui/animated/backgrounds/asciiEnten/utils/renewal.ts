import { clamp } from "./math.ts";
import { NEW_SPECIES, isShark } from "./fish/species.ts";
import type { Fish } from "./fish/types.ts";
import type { Counts, FishSpecies, RenewableOptions } from "./types.ts";

/**
 * `renewable`: now and then some fish swim out through the edges and, as they go, new random fish (new species mix, new
 * colours) swim in from other edges, so the pond keeps changing without ever filling up. The head count of the loose fish
 * (everything that is not a shark, a ghost, a schooling fish or an Enten ring koi) never goes above the preset's own.
 */

export interface RenewalConfig {
	everyMs: number;
	batch: number;
}

export function resolveRenewable(v: boolean | RenewableOptions | undefined): RenewalConfig | null {
	if (!v) return null;
	const o = typeof v === "object" ? v : {};
	return { everyMs: Math.max(2000, o.everyMs ?? 9000), batch: clamp(Math.round(o.batch ?? 2), 1, 8) };
}

export interface RenewalEnv {
	rand: () => number;
	C: Counts;
	/** the live setting (read every tick, so it can be switched on and off) */
	config: () => RenewalConfig | null;
	fish: () => Array<Fish>;
	/** a fish swims off through the nearest edge and is removed once out */
	leave: (f: Fish) => void;
	/** a new fish just outside the view */
	spawn: (sp: FishSpecies) => Fish;
	width: () => number;
	height: () => number;
	/** an egg or the intro is running: leave the pond alone */
	busy: () => boolean;
}

export interface Renewal {
	step: (dt: number) => void;
	/** head count the loose fish may reach */
	cap: () => number;
	/** the loose fish on screen now, leaving ones included */
	count: () => number;
	state: () => { count: number; cap: number; leaving: number; owed: number; cycles: number };
}

/** the loose fish: what `renewable` swaps and what `cap` bounds */
export const isLoose = (f: Fish): boolean => !f.ghost && !isShark(f.species) && f.group < 0 && !f.orbit && !f.rainbow && !f.circle && !f.leapKoi && !f.carried;

export function createRenewal(env: RenewalEnv): Renewal {
	const { rand, C } = env;
	const KINDS = new Set<FishSpecies>(["saury", "mackerel"]);
	const cap = () => Math.max(1, Math.round(C.koi) + NEW_SPECIES.reduce((n, sp, k) => n + (KINDS.has(sp) ? 0 : (C.extra?.[k] ?? 0)), 0));
	const loose = () => env.fish().filter(isLoose);
	/** what crowds the screen: the loose fish, less those already out of view on their way off */
	const onScreen = (f: Fish) => f.x > -f.length * 0.3 && f.y > -f.length * 0.3 && f.x < env.width() + f.length * 0.3 && f.y < env.height() + f.length * 0.3;
	const crowd = () => loose().filter((f) => !f.departing || onScreen(f)).length;
	const leavable = (f: Fish) => !f.departing && !f.exiting && !f.hooked && !f.grabbed && !f.leap && !f.arrive && f.species !== "tuna";
	let acc = 0;
	let owed = 0;
	let cycles = 0;
	let fillT = 0;
	return {
		cap,
		count: crowd,
		state: () => {
			const l = loose();
			return { count: crowd(), cap: cap(), leaving: l.filter((f) => f.departing).length, owed, cycles };
		},
		step: (dt) => {
			const cfg = env.config();
			if (!cfg) {
				acc = 0;
				owed = 0;
				return;
			}
			if (env.busy()) return;
			acc += dt * 1000;
			if (acc >= cfg.everyMs) {
				acc = 0;
				const l = loose();
				const leaving = l.filter((f) => f.departing).length;
				// pick some that are on screen and free to go; never more than a batch on their way out at once
				const W = env.width();
				const H = env.height();
				const free = l.filter((f) => leavable(f) && f.x > 0 && f.y > 0 && f.x < W && f.y < H);
				// those nearer an edge go first (the far ones would take a long while to get out)
				const edge = (f: Fish) => Math.min(f.x, W - f.x, f.y, H - f.y);
				free.sort((a, b) => edge(a) - edge(b));
				const n = Math.min(cfg.batch - leaving, free.length - 1);
				for (let k = 0; k < n; k++) {
					const i = Math.floor(rand() * rand() * Math.max(1, free.length * 0.7));
					const f = free.splice(i, 1)[0];
					env.leave(f);
					owed++;
				}
				if (n > 0) cycles++;
			}
			// the replacements swim in while the others are going: only while there is room under the cap
			fillT -= dt;
			if (owed > 0 && fillT <= 0) {
				fillT = 1.1 + rand() * 1.4;
				const l = loose();
				if (crowd() < cap()) {
					// the mix stays that of the pond; the colours (a koi's variety, the shades) are drawn afresh
					const sp = l.length ? l[Math.floor(rand() * l.length)].species : "koi";
					env.fish().push(env.spawn(sp));
					owed--;
				} else if (l.every((f) => !f.departing)) owed = 0;
			}
		},
	};
}
