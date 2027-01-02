import { isShellSettling } from "@/components/ui/sidebar/utils/shellSettling.ts";
import { useInView, usePageInView, useReducedMotion } from "motion/react";
import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

import type { Rgb } from "./dither.ts";

export type DitherTools = {
	canvas: HTMLCanvasElement;
	/** Seconds since the last frame. Zero under reduced motion, and while `still`. */
	elapsed: number;
	/** Any CSS colour as RGB. The canvas does the parsing, so `oklab()` and `color-mix()` work too. */
	rgb: (color: string) => Rgb;
};

type DitherCanvasOptions = {
	cols: number;
	rows: number;
	fps: number;
	/** Nothing moves in it: painted once per React render, like under reduced motion. */
	still?: boolean;
	paint: (image: ImageData, tools: DitherTools) => void;
};

/** Colours that were read before. A painter asks for the same few on every frame, and reading one fills a pixel and reads it back. */
const KNOWN_RGB = new Map<string, Rgb>();
/** A colour that fades (the accent, when the mode changes) is a new string on each frame. Past this many the list starts over. */
const MOST_KNOWN = 256;

function readRgb(ctx: CanvasRenderingContext2D, color: string): Rgb {
	const known = KNOWN_RGB.get(color);
	if (known) return known;
	ctx.clearRect(0, 0, 1, 1);
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 1, 1);
	const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
	const rgb: Rgb = [r, g, b];
	// One that names another colour (`currentColor`, `var()`) can mean something else next time.
	if (!/current|var\(/i.test(color)) {
		if (KNOWN_RGB.size >= MOST_KNOWN) KNOWN_RGB.clear();
		KNOWN_RGB.set(color, rgb);
	}
	return rgb;
}

/**
 * A canvas with one pixel per dither cell, repainted at a fixed, low rate. Scale it up with CSS and `image-rendering: pixelated`.
 *
 * Why slow on purpose: the pattern should step like ink on paper, not blur like video.
 * The loop also holds still while the sidebar opens or closes, when the page needs every frame.
 * Trap: off screen or in a hidden window there is no loop at all. Reduced motion has none either: it paints once per React render instead.
 *
 * @example
 * ```ts
 * const canvasRef = useDitherCanvas({ cols, rows, fps: 15, paint: (image, { elapsed }) => paintRiver(image, frame) });
 * ```
 */
export default function useDitherCanvas({ cols, rows, fps, still = false, paint }: DitherCanvasOptions): RefObject<HTMLCanvasElement | null> {
	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const imageRef = useRef<ImageData | null>(null);
	const lastRef = useRef<number>(0);

	// Hooks
	const inView = useInView(canvasRef, { margin: "80px" });
	const pageVisible = usePageInView();
	const reduced = Boolean(useReducedMotion()) || still;

	// Constants
	const active = inView && pageVisible !== false && cols > 1 && rows > 1;

	// Functions
	const draw = useEffectEvent((clock: number): void => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d", { willReadFrequently: true });
		if (!canvas || !ctx) return;
		if (imageRef.current === null || canvas.width !== cols || canvas.height !== rows) {
			canvas.width = cols;
			canvas.height = rows;
			imageRef.current = ctx.createImageData(cols, rows);
		}
		const elapsed = reduced ? 0 : Math.min(0.25, (clock - lastRef.current) / 1000);
		lastRef.current = clock;
		paint(imageRef.current, { canvas, elapsed, rgb: (color) => readRgb(ctx, color) });
		ctx.putImageData(imageRef.current, 0, 0);
	});

	// Effects
	useEffect(() => {
		if (!active || reduced) return;
		let frame = 0;
		let painted = 0;
		const loop = (clock: number): void => {
			frame = requestAnimationFrame(loop);
			// By the number of the step, not by the time since the last one: canvases of one rate paint on the same frames, and
			// 15 a second falls on every second step of the calm beat (`calmBeat.ts`).
			const step = Math.floor((clock * fps) / 1000);
			if (step === painted || isShellSettling()) return;
			painted = step;
			draw(clock);
		};
		frame = requestAnimationFrame(loop);
		return (): void => cancelAnimationFrame(frame);
	}, [active, reduced, fps]);

	useEffect(() => {
		// `paint` only writes pixels into the canvas; no state goes back to the parent.
		// react-doctor-disable-next-line react-doctor/no-pass-data-to-parent
		if (active && reduced) draw(performance.now());
	});

	return canvasRef;
}
