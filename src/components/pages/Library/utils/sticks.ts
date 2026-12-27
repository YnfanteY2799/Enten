/**
 * The box of sticks of *Pick for me*, as a small simulation: the sticks slide in the box as it is shaken, one works itself out, leaps, and
 * falls as a stick does. In pixels and seconds, with y going down. It only counts; `useStickBox` draws it.
 */

/** Where it happens: the size of the scene, its floor, where the box stands and how deep it is. */
export const SCENE = { width: 900, height: 610, floor: 540, home: { x: 210, y: 540 }, rim: 214 } as const;

const GRAVITY = 2500;
/** The other sticks never come out further than this. */
const RATTLE = 74;
/** The chosen one leaps once it has crept this far. */
const READY = 112;
const LEAP = 900;

export type Stick = {
	/** How it leans in the box, in radians. */
	lean: number;
	/** How far from the middle its foot stands. */
	off: number;
	length: number;
	/** How far out it is, and how fast. */
	out: number;
	speed: number;
	/** The bit it leans more while it rattles. */
	shiver: number;
	/** No two are as loose. */
	loose: number;
};

/** The stick that came out, as a rod that turns around its middle. */
export type FallingStick = {
	index: number;
	length: number;
	angle: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	spin: number;
	/** Seconds it has lain still, and seconds since it touched the floor. */
	still: number;
	landed: number;
};

export type StickBox = {
	x: number;
	y: number;
	tilt: number;
	vx: number;
	vy: number;
	/** The stick that is going to come out. -1: not known yet. */
	chosen: number;
	creep: number;
	leaping: boolean;
	falling: FallingStick | null;
	/** Where the stick hit the floor since the last look, and how hard, 0 to 1. */
	hits: Array<{ x: number; force: number }>;
	sticks: Array<Stick>;
};

/** Where the hand wants the box. `stiff`: how closely it follows. */
export type Hand = { x: number; y: number; tilt: number; stiff: number };

export const AT_REST: Hand = { ...SCENE.home, tilt: 0, stiff: 13 };

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value));
}

export function makeBox(count: number): StickBox {
	const middle = (count - 1) / 2;
	return {
		...SCENE.home,
		tilt: 0,
		vx: 0,
		vy: 0,
		chosen: -1,
		creep: 0,
		leaping: false,
		falling: null,
		hits: [],
		sticks: Array.from({ length: count }, (_, index) => {
			const side = middle === 0 ? 0 : (index - middle) / middle;
			return { lean: side * 0.17, off: side * 43, length: 312 + ((index * 53) % 5) * 9, out: 0, speed: 0, shiver: 0, loose: 0.7 + Math.random() * 0.6 };
		}),
	};
}

/** One end of the rod on the floor: it bounces, turns and rubs. */
function bounce(rod: FallingStick, rx: number, ry: number, hits: StickBox["hits"]): boolean {
	const over = rod.y + ry - (SCENE.floor - 7);
	if (over < 0) return false;
	const down = rod.vy + rod.spin * rx;
	rod.y -= over;
	if (down <= 0) return true;
	const inertia = rod.length ** 2 / 12;
	const push = ((1 + (down > 130 ? 0.42 : 0)) * down) / (1 + rx ** 2 / inertia);
	if (down > 260) hits.push({ x: rod.x + rx, force: Math.min(1, down / 1300) });
	rod.vy -= push;
	rod.spin -= (rx * push) / inertia;
	const along = rod.vx - rod.spin * ry;
	const rub = clamp(-along / (1 + ry ** 2 / inertia), -0.3 * push, 0.3 * push);
	rod.vx += rub;
	rod.spin -= (ry * rub) / inertia;
	return true;
}

function fall(rod: FallingStick, dt: number, hits: StickBox["hits"]): void {
	rod.vy += GRAVITY * dt;
	rod.x += rod.vx * dt;
	rod.y += rod.vy * dt;
	rod.angle += rod.spin * dt;
	const ex = (Math.sin(rod.angle) * rod.length) / 2;
	const ey = (-Math.cos(rod.angle) * rod.length) / 2;
	const touches = [bounce(rod, ex, ey, hits), bounce(rod, -ex, -ey, hits)].some(Boolean);
	// It never leaves the scene.
	for (const [wall, side] of [
		[SCENE.width + 40, 1],
		[-20, -1],
	] as const) {
		const past = (rod.x + Math.abs(ex) * side - wall) * side;
		if (past <= 0 || rod.vx * side <= 0) continue;
		rod.x -= past * side;
		rod.vx *= -0.4;
		rod.spin *= 0.7;
	}
	if (touches) {
		rod.landed += dt;
		rod.vx *= Math.exp(-dt * 3);
	}
	rod.still = touches && Math.abs(rod.spin) < 0.35 && Math.abs(rod.vy) < 60 && Math.abs(rod.vx) < 60 ? rod.still + dt : 0;
}

function slide(box: StickBox, stick: Stick, index: number, dt: number, shake: number): void {
	const mine = index === box.chosen;
	const low = mine ? box.creep : 0;
	stick.speed = (stick.speed + (-GRAVITY * Math.cos(box.tilt) - shake * 0.3 * stick.loose) * dt) * Math.exp(-dt * 2.2);
	stick.out += stick.speed * dt;
	if (mine && box.leaping) stick.speed = Math.max(stick.speed, LEAP);
	else if (stick.out > RATTLE + low) {
		stick.out = RATTLE + low;
		stick.speed = Math.min(0, stick.speed);
	} else if (stick.out < low) {
		stick.out = low;
		stick.speed = Math.abs(stick.speed) > 90 ? -stick.speed * 0.3 : 0;
	}
	stick.shiver += ((Math.abs(shake) > 2500 ? (Math.random() - 0.5) * 0.16 : 0) - stick.shiver) * dt * 18;
}

/** The chosen stick is over the rim: from here on it is a rod of its own. */
function release(box: StickBox, stick: Stick, index: number, ux: number, uy: number): void {
	const angle = box.tilt + stick.lean + stick.shiver;
	const footX = box.x + Math.cos(box.tilt) * stick.off + ux * (20 + stick.out);
	const footY = box.y + Math.sin(box.tilt) * stick.off + uy * (20 + stick.out);
	box.falling = {
		index,
		length: stick.length,
		angle,
		x: footX + (Math.sin(angle) * stick.length) / 2,
		y: footY - (Math.cos(angle) * stick.length) / 2,
		vx: stick.speed * ux * 0.95 + box.vx * 0.1,
		vy: stick.speed * uy,
		spin: 4.6 + Math.random() * 2.4,
		still: 0,
		landed: 0,
	};
}

function step(box: StickBox, dt: number, hand: Hand): void {
	const { x, y, vx, vy } = box;
	const follow = 1 - Math.exp(-dt * hand.stiff);
	box.x += (hand.x - x) * follow;
	box.y += (hand.y - y) * follow;
	box.tilt += (hand.tilt - box.tilt) * (1 - Math.exp(-dt * 14));
	box.vx = (box.x - x) / dt;
	box.vy = (box.y - y) / dt;
	const ux = Math.sin(box.tilt);
	const uy = -Math.cos(box.tilt);
	const shake = clamp(((box.vx - vx) * ux + (box.vy - vy) * uy) / dt, -30_000, 30_000);
	if (box.chosen >= 0 && !box.falling) {
		box.creep = Math.min(READY + 8, box.creep + Math.abs(shake) * dt * 0.0062);
		// It leaps on the way up, as when a real box is thrown.
		if (box.creep >= READY && box.vx * ux + box.vy * uy > 60) box.leaping = true;
	}
	for (const [index, stick] of box.sticks.entries()) {
		if (box.falling?.index === index) continue;
		slide(box, stick, index, dt, shake);
		if (index === box.chosen && box.leaping && stick.out > SCENE.rim) release(box, stick, index, ux, uy);
	}
	if (box.falling) fall(box.falling, dt, box.hits);
}

/** Moves everything on by `seconds`, in steps small enough that nothing goes through the floor. */
export function moveBox(box: StickBox, seconds: number, hand: Hand): void {
	const steps = 6;
	for (let index = 0; index < steps; index++) step(box, seconds / steps, hand);
}

/** The hand that shakes the box for you: lift it, tilt it, and shake it along its length, harder and harder. */
export function shakingHand(time: number): Hand {
	const lift = Math.min(1, time / 0.28);
	const up = lift * lift * (3 - 2 * lift);
	const tilt = 0.4 * up;
	const reach = clamp((time - 0.2) / 0.9, 0, 1) * 19 + (time > 0.2 ? 9 : 0);
	const throwOut = Math.sin((time - 0.2) * Math.PI * 2 * 5.6) * reach;
	return {
		x: SCENE.home.x + 22 * up + Math.sin(tilt) * throwOut + Math.sin(time * 9.1) * 7 * up,
		y: SCENE.home.y - 62 * up - Math.cos(tilt) * throwOut,
		tilt: tilt + Math.sin(time * 13) * 0.05 * up,
		stiff: 60,
	};
}

/** The hand of the user: the box hangs from the pointer and leans into its way. */
export function heldHand(box: StickBox, x: number, y: number): Hand {
	return { x, y: Math.min(SCENE.home.y, y), tilt: clamp(0.22 + box.vx * 0.00035, -0.6, 0.6), stiff: 34 };
}

const DIGITS = "一二三四五六七八九十";

/** 1 to 99 as it is written on a stick: 十二. */
export function kanjiNumber(value: number): string {
	const tens = Math.floor(value / 10);
	const ones = value % 10;
	return `${tens > 1 ? DIGITS[tens - 1] : ""}${tens > 0 ? "十" : ""}${ones > 0 ? DIGITS[ones - 1] : ""}`;
}
