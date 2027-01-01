import { forgetPicture, waterPainter, type WaterPicture } from "./waterPainter.ts";
import { useInView, usePageInView, useReducedMotion } from "motion/react";
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { everyFrame } from "./waterClock.ts";
import { risen } from "./waterLevel.ts";
import { loadReadable } from "./ink.ts";
import useStir from "./useStir.ts";

type WaterOptions = { cover: string | null; level: number; seed: number };

/** How far from the window the picture is made ready. */
const NEAR = "300px";
/** What the water keeps of a cover: it is seen through waves. */
const KEPT = { width: 320, height: 480 } as const;
/** More canvas pixels than this in a CSS one are not seen in something that moves. */
const SHARPEST = 1.5;
/** How much faster time goes in stirred water. */
const RUSH = 0.7;

/** The part of the cover a card shows, as `ShelfPicture` cuts it. */
function cut(picture: HTMLImageElement): WaterPicture {
	const { width, height } = KEPT;
	const canvas = new OffscreenCanvas(width, height);
	const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight);
	const [wide, high] = [picture.naturalWidth * scale, picture.naturalHeight * scale];
	canvas.getContext("2d")?.drawImage(picture, (width - wide) / 2, (height - high) * 0.25, wide, high);
	return canvas;
}

/**
 * Paints the water of a card on its canvas, at `level` of its height, while it can be seen (D-80). Under reduced motion it stands still, at the right
 * height. The pointer over the card stirs it.
 *
 * Trap: its picture is let go far from the window. Five hundred of them do not fit in memory.
 *
 * @example
 * ```tsx
 * const canvasRef = useRef<HTMLCanvasElement>(null);
 * useWater(canvasRef, { cover: item.cover, level: 0.4, seed: item.seriesId });
 * <canvas ref={canvasRef} className="lib-sea" />
 * ```
 */
export default function useWater(canvasRef: RefObject<HTMLCanvasElement | null>, { cover, level, seed }: WaterOptions): void {
	// Refs
	/** What the page scrolls in: a margin only counts from its edges. */
	const [pageRef] = useState<RefObject<HTMLElement | null>>(() => ({ current: document.getElementById("enten-main") }));
	const pictureRef = useRef<WaterPicture | null>(null);
	const nowRef = useRef({ time: 0, level });

	// Hooks
	const near = useInView(canvasRef, { root: pageRef, margin: NEAR });
	const seen = useInView(canvasRef);
	const awake = usePageInView() !== false;
	const reduce = Boolean(useReducedMotion());
	const stirOf = useStir(canvasRef);

	// Functions
	const draw = useEffectEvent((elapsed: number): void => {
		const canvas = canvasRef.current;
		const target = canvas?.getContext("2d");
		const painter = waterPainter();
		if (!canvas || !target) return;
		// Nothing to paint it with: `library.css` has plain water for that.
		canvas.toggleAttribute("data-plain", painter === null);
		const { offsetWidth: width, offsetHeight: height } = canvas;
		if (!painter || width === 0 || height === 0) return;
		const scale = Math.min(SHARPEST, window.devicePixelRatio || 1);
		const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
		if (canvas.width !== wide || canvas.height !== high) {
			canvas.width = wide;
			canvas.height = high;
		}
		const now = nowRef.current;
		const { stir, pointer } = stirOf(elapsed);
		now.time += elapsed * (1 + stir * RUSH);
		now.level = risen(now.level, level, elapsed);
		painter.paint(target, {
			picture: pictureRef.current,
			width,
			height,
			scale,
			time: now.time,
			level: now.level,
			seed: (seed * 1.37) % 10,
			stir,
			pointer,
		});
	});

	// Effects
	useEffect(() => {
		if (cover === null || !near) return undefined;
		let gone = false;
		void loadReadable(cover).then((picture) => {
			if (gone || !picture) return;
			pictureRef.current = cut(picture);
			draw(0);
		});
		return (): void => {
			gone = true;
			if (pictureRef.current) forgetPicture(pictureRef.current);
			pictureRef.current = null;
		};
	}, [cover, near]);

	useEffect(() => {
		if (!seen || !awake || reduce) return undefined;
		return everyFrame(draw);
	}, [seen, awake, reduce]);

	useEffect(() => {
		if (seen && awake && reduce) draw(0);
	});
}
