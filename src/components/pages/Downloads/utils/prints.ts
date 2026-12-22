import { ditherAt, putCell, scatter, type Rgb } from "@/components/ui/dither/dither.ts";

/**
 * Every scene is drawn on a sheet of 24 × 34, with what matters around its middle. A wide tile shows only that middle,
 * so whatever runs to the edge has to run well past it: from `LEFT` to `RIGHT`.
 */
const WIDTH = 24;
const HEIGHT = 34;
const LEFT = -14;
const RIGHT = 38;
const MIDDLE = WIDTH / 2;

/** A wide tile shows this much of the height. */
const WIDE_HEIGHT = 25;

/** Drawn larger than it is printed and read back one dot per cell. Smooth edges would turn into noise in the dither. */
const OVERSAMPLE = 4;

type Ctx = CanvasRenderingContext2D;
type Point = readonly [x: number, y: number];

/** The plates of the print. Red is how much ink a cell gets, green how much of the accent colour. Black is bare paper. */
const PAPER = "#000";
const INK = "#f00";
const ACCENT = "#0f0";

function ink(strength: number): string {
	return `rgb(${Math.round(strength * 255)} 0 0)`;
}

function accent(strength: number): string {
	return `rgb(0 ${Math.round(strength * 255)} 0)`;
}

function fade(ctx: Ctx, fromY: number, toY: number, from: string, to: string): CanvasGradient {
	const gradient = ctx.createLinearGradient(0, fromY, 0, toY);
	gradient.addColorStop(0, from);
	gradient.addColorStop(1, to);
	return gradient;
}

function band(ctx: Ctx, fromY: number, toY: number, fill: string | CanvasGradient): void {
	ctx.fillStyle = fill;
	ctx.fillRect(LEFT, fromY, RIGHT - LEFT, toY - fromY);
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
	ctx.fillStyle = fill;
	ctx.fill();
}

function shape(ctx: Ctx, points: ReadonlyArray<Point>, fill: string | CanvasGradient): void {
	ctx.beginPath();
	for (const [x, y] of points) ctx.lineTo(x, y);
	ctx.closePath();
	ctx.fillStyle = fill;
	ctx.fill();
}

function blob(ctx: Ctx, path: string, fill: string | CanvasGradient): void {
	ctx.fillStyle = fill;
	ctx.fill(new Path2D(path));
}

function line(ctx: Ctx, path: string, width: number, color: string): void {
	ctx.lineWidth = width;
	ctx.strokeStyle = color;
	ctx.stroke(new Path2D(path));
}

/** Short strokes of light on water. */
function ripples(ctx: Ctx, fromY: number, color: string): void {
	for (let row = 0; row < 9; row++) {
		const y = fromY + row * 1.7;
		for (let x = LEFT + ((row * 5) % 7); x < RIGHT; x += 9 - (row % 3)) line(ctx, `M${x} ${y}h${2.5 + (row % 3)}`, 0.7, color);
	}
}

/** Long flat clouds with round ends, like the gold ones on a folding screen. */
function cloud(ctx: Ctx, x: number, y: number, length: number, color: string): void {
	line(ctx, `M${x} ${y}h${length}M${x + length * 0.22} ${y - 1.9}h${length * 0.5}M${x + length * 0.36} ${y + 1.9}h${length * 0.46}`, 2, color);
}

/** The light a scene is printed in. Two rows with the same picture rarely share it too. */
type Sky = "dawn" | "day" | "night";

function paintSky(ctx: Ctx, sky: Sky, horizon: number): void {
	if (sky === "night") band(ctx, -4, horizon, fade(ctx, -2, horizon, ink(0.62), ink(0.06)));
	else if (sky === "dawn") band(ctx, -4, horizon, fade(ctx, -2, horizon, accent(0), accent(0.42)));
	else band(ctx, -4, horizon, fade(ctx, -2, horizon * 0.75, ink(0.34), ink(0)));
}

type Scene = (ctx: Ctx, sky: Sky) => void;

const fuji: Scene = (ctx, sky) => {
	band(ctx, -4, 28, fade(ctx, 0, 24, ink(sky === "dawn" ? 0.5 : 0.8), ink(0.1)));
	cloud(ctx, 14, 8, 12, PAPER);
	shape(
		ctx,
		[
			[-13, 29],
			[1, 21],
			[8.4, 10],
			[10, 8.8],
			[14, 8.8],
			[15.6, 10],
			[23, 21],
			[37, 29],
		],
		ACCENT,
	);
	shape(
		ctx,
		[
			[5, 15.2],
			[8.4, 10],
			[10, 8.8],
			[14, 8.8],
			[15.6, 10],
			[19, 15.2],
			[16.6, 14.6],
			[15, 18],
			[12.6, 14.6],
			[10.4, 18.6],
			[8.6, 14.8],
		],
		PAPER,
	);
	band(ctx, 28, 36, INK);
	for (let x = LEFT; x < RIGHT; x += 3.1)
		shape(
			ctx,
			[
				[x - 2, 29],
				[x, 24.4 + ((x * 7) % 3)],
				[x + 2, 29],
			],
			INK,
		);
	ripples(ctx, 31, PAPER);
};

const wave: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 26);
	disc(ctx, 18.6, 7, 3.4, ACCENT);
	blob(ctx, "M-14 38V14C-9 6 -2 3 5 4.6 12 6.4 16 11 15.6 17 13.8 13.4 10.4 12.4 8.4 14.6 5.8 17.8 7.8 23.4 13.6 25 20 26.8 27 25 38 21V38Z", INK);
	// Foam: claws along the crest, and what flies off them.
	line(ctx, "M-6 8.4C-1 5.4 6 6 10 9", 1, PAPER);
	for (const [x, y, r] of [
		[10.6, 9.4, 1.2],
		[13, 11.6, 1.2],
		[14.8, 14.4, 1.1],
	] as const)
		disc(ctx, x, y, r, PAPER);
	for (const [x, y, r] of [
		[18, 14, 0.8],
		[19.4, 18, 0.7],
		[17.4, 20.4, 0.7],
	] as const)
		disc(ctx, x, y, r, INK);
	line(ctx, "M-12 22C-8 14 -3 11 2 11.6M-10 27C-5 19 -2 16.4 2 16.6M-6 32C-2 25 0 22.4 3 22M3 29C11 32 20 30.4 34 26M8 33.4C16 35 24 33.4 34 31", 1, PAPER);
};

const torii: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 24);
	disc(ctx, 12, 14.5, 5.2, sky === "dawn" ? PAPER : ink(0.34));
	shape(
		ctx,
		[
			[LEFT, 24],
			[-4, 21],
			[2, 23],
			[7, 21.6],
			[14, 23.4],
			[22, 20.6],
			[RIGHT, 24],
		],
		ink(0.55),
	);
	band(ctx, 24, 36, fade(ctx, 24, 35, ink(0.28), ink(0.8)));
	ripples(ctx, 25.6, PAPER);
	line(ctx, "M6.6 26v5M17.4 26v5", 1.6, accent(0.6));
	blob(ctx, "M1.6 8.6C6 10 18 10 22.4 8.6L21.8 11.6C17 12.4 7 12.4 2.2 11.6Z", ACCENT);
	line(ctx, "M4.4 15.4h15.2", 1.5, ACCENT);
	line(ctx, "M7 11.6 6.2 26.4M17 11.6l.8 14.8M12 11.6v3.6", 1.9, ACCENT);
};

const moon: Scene = (ctx) => {
	band(ctx, -4, 36, fade(ctx, 4, 34, ink(0.95), ink(0.5)));
	disc(ctx, 12.5, 14, 8.6, ACCENT);
	for (const [x, y] of [
		[2, 4],
		[22.4, 4],
		[-3, 9],
		[28, 13],
		[1.4, 25],
		[-7, 16],
	] as const)
		disc(ctx, x, y, 0.7, PAPER);
	line(ctx, "M7 11.4q1.8 -2 3 0q1.6 -2 3 0M13 15.4q1.4 -1.6 2.4 0q1.2 -1.6 2.4 0", 1.1, INK);
	line(ctx, "M-8 20.4H10M2 23H24M12 25.6H34", 1.7, PAPER);
};

const koi: Scene = (ctx, sky) => {
	band(ctx, -4, 36, ink(sky === "night" ? 0.72 : 0.4));
	line(ctx, "M20.4 27.6a4 2.4 0 1 0 .1 0M20.4 24.6a8 5.4 0 1 0 .1 0M1 5a4 2.6 0 1 0 .1 0", 0.9, PAPER);
	const body =
		"M9 4.4C13.4 2.6 17.8 6 17.6 11.4 17.4 16.4 13.6 18.6 12.4 22 11.8 24 12 25.4 12.6 27H9.4C7.2 24.4 7.2 21.4 7.6 18.6 8 15.4 4.6 13.4 5 9.4 5.2 7 6.8 5.2 9 4.4Z";
	const fins = "M6 11 0.8 13.6 2 17.4 7.4 15.4ZM16.6 13 21.6 17 18.4 19.6 14 17.6ZM9.6 26 5 32.4 10.6 31 15.4 33.4 12.6 26Z";
	line(ctx, body, 2.6, PAPER);
	line(ctx, fins, 2.2, PAPER);
	blob(ctx, fins, INK);
	blob(ctx, body, ACCENT);
	blob(ctx, "M8 11C11 9 14.6 10 16.4 12.6 14.6 15.6 10.6 15.6 8.4 14.2ZM8.4 20C9.8 18.8 11.8 19 12.8 20.2 12 22.4 9.6 22.6 8.2 22Z", PAPER);
	disc(ctx, 8, 7.4, 0.9, INK);
	disc(ctx, 14.6, 7.4, 0.9, INK);
};

const bamboo: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 34);
	disc(ctx, 14.4, 11, 5.6, ACCENT);
	for (const [x, width, strength] of [
		[-8, 3, 0.5],
		[-0.6, 2, 0.45],
		[4, 3.4, 1],
		[19.6, 3.4, 1],
		[28, 3, 0.6],
	] as const) {
		ctx.fillStyle = ink(strength);
		ctx.fillRect(x, -4, width, 42);
		for (let y = ((x * 3) % 7) + 2; y < 38; y += 8) {
			ctx.fillStyle = PAPER;
			ctx.fillRect(x - 0.4, y, width + 0.8, 0.9);
		}
	}
	for (const [x, y, flip] of [
		[7.4, 20, 1],
		[19.6, 14.6, -1],
		[19.6, 27, -1],
		[4, 10, -1],
	] as const) {
		const tip = (dx: number, dy: number): Point => [x + dx * flip, y + dy];
		shape(ctx, [tip(0, 0), tip(3.4, -2.6), tip(8, -2.2), tip(4, 0.4)], INK);
		shape(ctx, [tip(0, 0), tip(4, 1), tip(7, 4.6), tip(2.4, 2.8)], INK);
	}
};

const lantern: Scene = (ctx) => {
	band(ctx, -4, 36, ink(0.86));
	const glow = ctx.createRadialGradient(12, 17, 5, 12, 17, 17);
	glow.addColorStop(0, ink(0));
	glow.addColorStop(0.45, ink(0.2));
	glow.addColorStop(1, ink(0.86));
	band(ctx, -4, 36, glow);
	line(ctx, "M12 -4V8M12 26.5v5", 0.9, INK);
	blob(ctx, "M7.6 9.4C3.4 12 3.4 22 7.6 24.6H16.4C20.6 22 20.6 12 16.4 9.4Z", ACCENT);
	line(ctx, "M5.6 12h12.8M4.6 14.6h14.8M4.4 17.2h15.2M4.6 19.8h14.8M5.6 22.2h12.8", 0.7, PAPER);
	line(ctx, "M8 8.6h8M8 25.4h8", 1.8, INK);
	line(ctx, "M10.4 28v5M12 28v6M13.6 28v5", 0.7, ACCENT);
};

const blossom: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 34);
	disc(ctx, 7, 24, 4.6, ink(0.3));
	line(ctx, "M38 2C28 5 22 8 15 14 10 18.4 5 18.6 -2 23", 2.2, INK);
	line(ctx, "M20 9.6C16 7 13 6.6 8 4M14 15C15 20 18 23 19 28M8 18C6 14.6 4 13 0 11.6", 1.2, INK);
	for (const [x, y, size] of [
		[8, 4.6, 2.6],
		[14.4, 12.4, 3.4],
		[1.4, 12, 2.4],
		[18.6, 26, 2.8],
		[5.6, 18.8, 2.8],
		[20.4, 8, 2.4],
		[15.6, 20.4, 1.8],
		[27, 5, 2.8],
		[-4, 23, 2.6],
	] as const) {
		for (let petal = 0; petal < 5; petal++) {
			const angle = (petal / 5) * Math.PI * 2 + x;
			disc(ctx, x + Math.cos(angle) * size * 0.56, y + Math.sin(angle) * size * 0.56, size * 0.48, ACCENT);
		}
		disc(ctx, x, y, size * 0.26, PAPER);
	}
	for (const [x, y] of [
		[10, 25],
		[5, 29],
		[13, 31],
		[21, 18],
		[11.6, 22],
	] as const)
		disc(ctx, x, y, 0.8, ACCENT);
};

const pagoda: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 28);
	disc(ctx, 12, 12.5, 8, ACCENT);
	line(ctx, "M12 1V7", 0.9, INK);
	for (const [y, half] of [
		[7.4, 4.2],
		[12, 5.4],
		[17, 6.6],
		[22.2, 8],
	] as const) {
		blob(
			ctx,
			`M${MIDDLE - half - 1.6} ${y + 1.6}C${MIDDLE - half} ${y + 1.4} ${MIDDLE - 2} ${y - 0.4} 12 ${y - 1.4}C${MIDDLE + 2} ${y - 0.4} ${MIDDLE + half} ${y + 1.4} ${MIDDLE + half + 1.6} ${y + 1.6}L${MIDDLE + half} ${y + 2.6}H${MIDDLE - half}Z`,
			INK,
		);
		ctx.fillStyle = INK;
		ctx.fillRect(MIDDLE - half * 0.6, y + 2, half * 1.2, 3.4);
		ctx.fillStyle = PAPER;
		ctx.fillRect(MIDDLE - half * 0.34, y + 3.2, half * 0.68, 1.1);
	}
	shape(
		ctx,
		[
			[LEFT, 29],
			[-2, 26],
			[3, 28],
			[7, 27],
			[17, 27],
			[21, 28],
			[27, 25.6],
			[RIGHT, 29],
			[RIGHT, 38],
			[LEFT, 38],
		],
		fade(ctx, 26, 35, ink(0.95), ink(0.55)),
	);
};

const cat: Scene = (ctx, sky) => {
	paintSky(ctx, sky === "day" ? "night" : sky, 27);
	disc(ctx, 14.5, 11.6, 7, ACCENT);
	blob(
		ctx,
		"M7.4 27.4C5.6 22 7 18.6 9 16.8 7.4 15.6 7 13.6 7.4 8.8L10 11.2C11.2 10.8 12.2 10.8 13.4 11.2L16 8.8C16.4 13.6 16 15.6 14.4 16.8 16.6 18.6 17.8 22 16.2 27.4Z",
		INK,
	);
	line(ctx, "M15.6 26.4C20 27 21.6 24 20.4 20.6 20 19.4 20.4 18.4 21.4 18", 1.9, INK);
	band(ctx, 27, 36, fade(ctx, 27, 35, ink(0.95), ink(0.6)));
	line(ctx, `M${LEFT} 30h52M2 27v3M11 27v3M20 27v3M-7 27v3M29 27v3M6.5 30v4M15.5 30v4M24.5 30v4M-2.5 30v4`, 0.6, PAPER);
};

const boat: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 23);
	disc(ctx, 5.6, 9, 3.6, ACCENT);
	line(ctx, "M16.4 5.4q1.4 -1.4 2.4 .3q1 -1.7 2.4 -.3M20 10q1 -1 1.8 .2q.8 -1.2 1.8 -.2", 0.8, INK);
	shape(
		ctx,
		[
			[LEFT, 23.4],
			[-6, 20.4],
			[0, 22],
			[26, 22.4],
			[31, 20],
			[RIGHT, 23.4],
		],
		ink(0.4),
	);
	band(ctx, 23.2, 36, fade(ctx, 23.2, 35, ink(0.22), ink(0.85)));
	ripples(ctx, 26.6, PAPER);
	blob(ctx, "M12.6 6.4C18.4 9.4 20 15 18.8 20.6H12.6Z", INK);
	blob(ctx, "M11.2 8.4C7.4 12 6 16.4 6.2 20.6H11.2Z", ink(0.55));
	line(ctx, "M11.9 5v17", 0.8, INK);
	blob(ctx, "M2.6 21.8H22L18.6 26H6.4Z", INK);
	line(ctx, "M5 23.6h14", 0.7, ACCENT);
};

const umbrella: Scene = (ctx, sky) => {
	band(ctx, -4, 36, fade(ctx, 0, 34, ink(sky === "night" ? 0.7 : 0.3), ink(0.05)));
	for (let x = LEFT; x < RIGHT + 12; x += 4.6)
		line(
			ctx,
			`M${x} ${-3 + ((x * 7) % 5)}l-3 9M${x - 4} ${12 + ((x * 5) % 6)}l-3 9M${x - 8} ${26 + ((x * 3) % 5)}l-3 9`,
			0.5,
			sky === "night" ? PAPER : ink(0.8),
		);
	disc(ctx, 12, 17, 10.8, PAPER);
	disc(ctx, 12, 17, 10, ACCENT);
	ctx.lineWidth = 2.6;
	ctx.strokeStyle = PAPER;
	ctx.beginPath();
	ctx.arc(12, 17, 6.2, 0, Math.PI * 2);
	ctx.stroke();
	for (let rib = 0; rib < 12; rib++) {
		const angle = (rib / 12) * Math.PI * 2 + 0.2;
		line(ctx, `M12 17L${12 + Math.cos(angle) * 10.4} ${17 + Math.sin(angle) * 10.4}`, 0.6, INK);
	}
	disc(ctx, 12, 17, 1.9, INK);
};

const ramen: Scene = (ctx, sky) => {
	band(ctx, -4, 36, fade(ctx, 0, 30, sky === "dawn" ? accent(0.3) : ink(0.4), ink(0)));
	line(ctx, "M7 11C5 8.6 9 7 7 3.6M12 10.4C10 8 14 6 12 2M17 11C15 8.6 19 7 17 3.6", 1.2, sky === "dawn" ? INK : PAPER);
	line(ctx, "M14 16.6 25 3.6M16.4 17 28 6", 1.1, INK);
	blob(ctx, "M1 16.6C1 13.4 23 13.4 23 16.6Z", ink(0.4));
	disc(ctx, 7.6, 15.4, 2.6, PAPER);
	disc(ctx, 7.6, 15.6, 1.4, ACCENT);
	line(ctx, "M11.4 15.4q1.4 -1.8 2.8 0t2.8 0t2.8 0", 1, PAPER);
	blob(ctx, "M0.6 16.6H23.4C23.4 23.4 19.4 27.6 16 28.4V30.6H8V28.4C4.6 27.6 0.6 23.4 0.6 16.6Z", ACCENT);
	line(ctx, "M2.4 20.2h3v2.2h-1.4M8 20.2h3v2.2H9.6M13.4 20.2h3v2.2H15M18.8 20.2h3v2.2h-1.4", 0.8, PAPER);
	band(ctx, 30.6, 36, ink(0.75));
};

const train: Scene = (ctx, sky) => {
	paintSky(ctx, sky === "day" ? "dawn" : sky, 24);
	disc(ctx, 19, 8, 3.4, sky === "night" ? ACCENT : PAPER);
	cloud(ctx, -6, 8, 13, PAPER);
	cloud(ctx, 8, 12.4, 9, PAPER);
	band(ctx, 23.6, 36, fade(ctx, 23.6, 35, ink(0.2), ink(0.75)));
	ripples(ctx, 27, PAPER);
	blob(ctx, "M-14 15.6H17.6C20 15.6 21.4 17.4 21.8 19.6V23.4H-14Z", INK);
	line(ctx, "M-14 21.8H21.6", 0.9, ACCENT);
	ctx.fillStyle = PAPER;
	for (const x of [-11, -6.4, -1.8, 2.8, 7.4, 12]) ctx.fillRect(x, 17, 3.2, 2.6);
	ctx.fillRect(17, 17, 2.6, 2.6);
	line(ctx, "M4 15.6 6 13h4l2 2.6", 0.8, INK);
	line(ctx, `M${LEFT} 24.2h52`, 1, INK);
};

const streamers: Scene = (ctx, sky) => {
	paintSky(ctx, sky, 30);
	line(ctx, "M1.4 -4V38", 1.5, INK);
	for (const [y, fill, mark] of [
		[3, INK, PAPER],
		[13, ACCENT, PAPER],
		[23, INK, ACCENT],
	] as const) {
		ctx.save();
		ctx.translate(2.4, y);
		blob(ctx, "M0 1C5 -1.6 10 1.4 15.4 .4L21.6 -2 19.8 3.4 22.6 8.4 15.8 6.8C10 8.6 5 5.4 0 7.6Z", fill);
		disc(ctx, 3.8, 3.2, 1.7, PAPER);
		disc(ctx, 3.8, 3.2, 0.8, INK);
		line(ctx, "M9 2q2 2 0 4.2M13.4 2q2 2 0 4.2", 1.1, mark);
		ctx.restore();
	}
};

const SCENES: ReadonlyArray<Scene> = [fuji, koi, lantern, boat, cat, blossom, train, umbrella, torii, ramen, moon, streamers, wave, bamboo, pagoda];

const SKIES: ReadonlyArray<Sky> = ["dawn", "day", "night"];

/** The scenes that are still to be dealt, in a random order. */
let deck: Array<number> = [];

/** The print each download got, by key. */
const dealt = new Map<string, number>();

function shuffled(count: number): Array<number> {
	const cards = Array.from({ length: count }, (_, card) => card);
	for (let last = cards.length - 1; last > 0; last--) {
		const other = Math.floor(Math.random() * (last + 1));
		[cards[last], cards[other]] = [cards[other] ?? 0, cards[last] ?? 0];
	}
	return cards;
}

/**
 * A random print for a download, and the same one every time it is asked for again, until the app restarts.
 *
 * Why a deck and not a die: no picture comes twice before all of them have been on the table.
 *
 * @example
 * ```ts
 * printFor("torrent-3"); // 7231
 * ```
 */
export function printFor(key: string): number {
	const known = dealt.get(key);
	if (known !== undefined) return known;
	if (deck.length === 0) deck = shuffled(SCENES.length);
	// The rest of the number decides its light and the way it faces.
	const print = (deck.pop() ?? 0) + SCENES.length * Math.floor(Math.random() * 1000);
	dealt.set(key, print);
	return print;
}

/** One sheet for all prints. They are drawn one after the other, and only read back once each. */
let sheet: Ctx | null = null;

function openSheet(width: number, height: number): Ctx | null {
	sheet ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!sheet) return null;
	// Also clears it, and forgets every transform.
	sheet.canvas.width = width;
	sheet.canvas.height = height;
	return sheet;
}

/**
 * Prints a small picture in two inks. The number from `printFor` says which scene, its light, and which way it faces.
 *
 * @example
 * ```ts
 * paintPrint(image, printFor("torrent-3"), { ink, accent });
 * ```
 */
export function paintPrint(image: ImageData, print: number, colors: { ink: Rgb; accent: Rgb }): void {
	const { width: cols, height: rows } = image;
	const ctx = openSheet(cols * OVERSAMPLE, rows * OVERSAMPLE);
	const scene = SCENES[print % SCENES.length];
	image.data.fill(0);
	if (!ctx || !scene) return;

	const wide = cols > rows;
	const scale = (wide ? rows / WIDE_HEIGHT : cols / WIDTH) * OVERSAMPLE;
	const mirrored = scatter(print + 3) > 0.5 ? -1 : 1;
	ctx.fillStyle = PAPER;
	ctx.fillRect(0, 0, cols * OVERSAMPLE, rows * OVERSAMPLE);
	ctx.translate((cols / 2) * OVERSAMPLE, (rows / 2) * OVERSAMPLE);
	ctx.scale(scale * mirrored, scale);
	ctx.translate(-MIDDLE, -HEIGHT / 2);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	scene(ctx, SKIES[Math.floor(scatter(print * 5 + 1) * SKIES.length)] ?? "day");

	const { data } = ctx.getImageData(0, 0, cols * OVERSAMPLE, rows * OVERSAMPLE);
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const at = ((y * OVERSAMPLE + 2) * cols * OVERSAMPLE + x * OVERSAMPLE + 2) * 4;
			const threshold = ditherAt(x, y) * 255;
			if ((data[at + 1] ?? 0) > threshold) putCell(image, x, y, colors.accent, 255);
			else if ((data[at] ?? 0) > threshold) putCell(image, x, y, colors.ink, 225);
		}
	}
}
