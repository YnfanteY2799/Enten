import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintWave, waveDelay, WAVE_SECONDS, type WaveRun } from "../utils/wave.ts";
import { animate, useReducedMotion } from "motion/react";

type ShelfWaveProps = {
	/** The filter as text. Another one sends a wave. */
	filter: string;
	/** How many choices are in it: with fewer than before, the wave runs home. */
	size: number;
	children: ReactNode;
};

/** The part of the shelf in the window when the wave starts, in its own pixels. */
type Wave = { id: number; top: number; width: number; height: number; run: WaveRun };

/** A dither cell, in CSS pixels. */
const CELL = 4;
/** It comes in at the edge of the shelf, however far above it the choice is. Else it would be half over before you see it. */
const EDGE = 28;
/** Cards bob on it up to this many. */
const MOST = 60;

/** What was pressed: the choice, or the strip of the filter when the choice is gone with the press. */
function sourceOf(): DOMRect | undefined {
	const pressed = document.activeElement;
	const from = pressed && pressed !== document.body ? pressed : document.querySelector("[data-drawers]");
	return from?.getBoundingClientRect();
}

function bob(host: HTMLElement, box: DOMRect, run: WaveRun, top: number): void {
	const cards = [...host.querySelectorAll<HTMLElement>("[data-flow-card]")].filter((card) => {
		const { top: high, bottom } = card.getBoundingClientRect();
		return bottom > 0 && high < window.innerHeight;
	});
	for (const card of cards.slice(0, MOST)) {
		// Its place on the shelf is Motion's already, so what is in it moves.
		const inside = card.firstElementChild;
		if (!inside) continue;
		const { left, top: high, width, height } = card.getBoundingClientRect();
		const [x, y] = [left - box.left + width / 2, high - box.top - top + height / 2];
		const lean = Math.sign(x - run.x) * (run.back ? -1.6 : 1.6);
		animate(inside, { y: [0, -13, 4, 0], rotate: [0, lean, lean * -0.35, 0] }, { duration: 0.62, delay: waveDelay(x, y, run), ease: "easeInOut" });
	}
}

/** The wave itself. It is there only while it runs. */
function Water({ wave, onEnd }: { wave: Wave; onEnd: (id: number) => void }): ReactNode {
	// Refs
	const timeRef = useRef(0);
	const foamRef = useRef<HTMLSpanElement>(null);

	// Constants
	const { top, width, height, run, id } = wave;
	const cols = Math.ceil(width / CELL);
	const rows = Math.ceil(height / CELL);

	// Hooks
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 30,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!foamRef.current) return;
			timeRef.current += Math.min(elapsed, 0.06);
			const share = Math.min(1, timeRef.current / WAVE_SECONDS);
			paintWave(image, { share, run, cell: CELL, ink: rgb(getComputedStyle(canvas).color), foam: rgb(getComputedStyle(foamRef.current).color) });
			if (share === 1) onEnd(id);
		},
	});

	return (
		<span aria-hidden data-shelf-wave className="pointer-events-none absolute left-0 z-20 block overflow-hidden" style={{ top, width, height }}>
			<span ref={foamRef} hidden className="text-foreground" />
			<canvas ref={canvasRef} className="absolute top-0 left-0 text-primary [image-rendering:pixelated]" style={{ width: cols * CELL, height: rows * CELL }} />
		</span>
	);
}

/**
 * Sends a wave over the shelf each time a choice of the filter changes (D-85): it goes out from what you pressed, and the cards bob as it comes by.
 * Taking a choice off lets it run home. Typing in *Find* sends none, and neither does reduced motion.
 *
 * @example
 * ```tsx
 * <ShelfWave filter="genre=Drama" size={1}><ShelfGrid … /></ShelfWave>
 * ```
 */
export default function ShelfWave({ filter, size, children }: ShelfWaveProps): ReactNode {
	// Refs
	const hostRef = useRef<HTMLDivElement>(null);
	const lastRef = useRef({ filter, size });

	// State
	const [wave, setWave] = useState<Wave | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	// Before the paint, so the wave starts with the new shelf and not a frame after it.
	useLayoutEffect(() => {
		const last = lastRef.current;
		if (last.filter === filter) return;
		lastRef.current = { filter, size };
		const host = hostRef.current;
		if (!host || reduce) return;
		const box = host.getBoundingClientRect();
		const top = Math.max(0, -box.top);
		// An empty shelf is low, and the wave needs some room.
		const height = Math.max(Math.min(box.height - top, window.innerHeight - Math.max(0, box.top)), 0);
		if (height < CELL * 8) return;
		const from = sourceOf();
		const x = from ? from.left - box.left + from.width / 2 : box.width / 2;
		const y = Math.max(-EDGE, from ? from.top - box.top - top + from.height / 2 : 0);
		const far = Math.hypot(Math.max(x, box.width - x), Math.max(Math.abs(y), Math.abs(height - y)));
		const run: WaveRun = { x, y, far, back: size < last.size };
		setWave((now) => ({ id: (now?.id ?? 0) + 1, top, width: box.width, height, run }));
		bob(host, box, run, top);
	}, [filter, size, reduce]);

	return (
		<div ref={hostRef} className="relative">
			{children}
			{wave && <Water key={wave.id} wave={wave} onEnd={(id): void => setWave((now) => (now?.id === id ? null : now))} />}
		</div>
	);
}
