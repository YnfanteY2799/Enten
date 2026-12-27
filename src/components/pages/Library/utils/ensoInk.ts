import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

type EnsoFrame = {
	/** Seconds, for the pond and the koi. */
	time: number;
	/** How far along the series is, 0 to 1. The ink goes that far around. */
	progress: number;
	/** The window, in cells: its middle and how large it is. */
	x: number;
	y: number;
	r: number;
	/** Where the words start. The pond is still there. */
	floor: number;
	/** Which card it is, so no two brushes are alike. */
	seed: number;
	ink: Rgb;
	white: Rgb;
	red: Rgb;
	/** The wall, around the koi, so it stands off the ink. */
	wall: Rgb;
};

const TURN = Math.PI * 2;
/** The brush goes down a little left of the foot, and goes around clockwise. */
const START = Math.PI * 0.6;
/** The brush never quite closes the circle, until the series is finished. */
const REACH = 0.955;
/** The koi from its head back, in cells: how wide it is, and where it is red. */
const KOI: ReadonlyArray<readonly [size: number, red: boolean]> = [
	[1.3, false],
	[2.1, true],
	[2.6, true],
	[2.7, false],
	[2.4, false],
	[2, true],
	[1.5, true],
	[1, false],
	[1.7, false],
	[2.3, false],
];

/** For each cell how far it is from the middle of the window and how far around, from the start of the brush. The same for every card of a size. */
type Polar = { key: string; far: Float32Array; around: Float32Array };
let polar: Polar | null = null;

function polarOf(cols: number, rows: number, x: number, y: number): Polar {
	const key = `${cols}/${rows}/${x.toFixed(1)}/${y.toFixed(1)}`;
	if (polar?.key === key) return polar;
	const [far, around] = [new Float32Array(cols * rows), new Float32Array(cols * rows)];
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const [dx, dy] = [col - x, row - y];
			far[row * cols + col] = Math.hypot(dx, dy);
			around[row * cols + col] = ((Math.atan2(dy, dx) - START + TURN * 2) % TURN) / TURN;
		}
	}
	polar = { key, far, around };
	return polar;
}

function paintDisc(image: ImageData, x: number, y: number, size: number, color: Rgb): void {
	for (let row = Math.floor(y - size); row <= y + size; row++) {
		for (let col = Math.floor(x - size); col <= x + size; col++) {
			if ((col - x) ** 2 + (row - y) ** 2 <= size * size) putCell(image, col, row, color, 255);
		}
	}
}

/** The koi that pulls the ink. While there is some way to go it holds its place; once the circle is closed it swims around. */
function paintKoi(image: ImageData, frame: EnsoFrame, ring: number): void {
	const { time, progress, x, y, seed, white, red, wall } = frame;
	const head = progress >= 1 ? (time * 0.045 + scatter(seed)) % 1 : progress * REACH + 0.012 + Math.sin(time * 0.8 + seed) * 0.008;
	const body = KOI.map(([size, marked], index) => {
		const bend = Math.sin(time * 4.2 - index * 0.75 + seed) * index * 0.17;
		const angle = START + head * TURN - (index * 1.75) / ring;
		return { x: x + Math.cos(angle) * (ring + bend), y: y + Math.sin(angle) * (ring + bend), size, marked };
	});
	for (const part of body) paintDisc(image, part.x, part.y, part.size + 1.2, wall);
	for (const part of [...body].reverse()) paintDisc(image, part.x, part.y, part.size, part.marked ? red : white);
}

/**
 * Paints a card of *Enso* in ordered dither: the pond around the window, the circle of a brush as far around as you are, and the koi at its end.
 *
 * @example
 * ```ts
 * paintEnso(image, { time, progress: 0.4, x: 42, y: 50, r: 31, floor: 92, seed: 7, ink, white, red, wall });
 * ```
 */
export function paintEnso(image: ImageData, frame: EnsoFrame): void {
	const { width: cols, height: rows } = image;
	const { time, progress, x, y, r, floor, seed, ink } = frame;
	const { far, around } = polarOf(cols, rows, x, y);
	const ring = r + 4;
	const reach = progress >= 1 ? 1 : progress * REACH;
	image.data.fill(0);

	for (let row = 0; row < rows; row++) {
		const calm = 1 - smoothstep(floor - 6, floor + 4, row);
		for (let col = 0; col < cols; col++) {
			const at = row * cols + col;
			const distance = far[at] ?? 0;
			if (distance < r - 2.5) continue;
			const place = around[at] ?? 0;
			// The brush is full where it starts and runs dry on its way.
			const wide = 3.7 - 1.7 * place + 0.7 * Math.sin(place * 31 + seed) * place;
			const off = distance - ring - Math.sin(place * 9 + seed * 1.7) * 0.6;
			const inBrush = Math.abs(off) < wide;
			if (inBrush && place <= reach) {
				const streak = scatter(Math.round(off * 1.4) + seed * 3) * (0.25 + place * 0.75);
				const flow = 0.1 * Math.sin(place * 44 - time * 2.2);
				if (1.12 - streak * 0.72 + flow > ditherAt(col, row)) putCell(image, col, row, ink, 255);
				continue;
			}
			// What is left of the circle is a trace, and rings go out over the pond from it.
			const trace = inBrush && place < REACH ? 0.2 : 0;
			const out = distance - ring;
			const pond = out < 0 ? 0 : Math.max(0, 0.34 * Math.exp(-out / 13) + 0.13 * Math.sin(out * 0.62 - time * 1.5 + seed)) * calm;
			if (Math.max(trace, pond) > ditherAt(col, row)) putCell(image, col, row, ink, trace > pond ? 150 : 105);
		}
	}
	paintKoi(image, frame, ring);
}
