import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintWave, waveDelay, WAVE_SECONDS, type WaveRun } from "../utils/wave.ts";
import { animate, useReducedMotion } from "motion/react";
import { dissolve } from "../utils/dissolve.ts";

import type { Deal } from "../utils/deal.ts";

type ShelfWaveProps = {
	/** The filter as text. Another one sends a wave. */
	filter: string;
	/** How many choices are in it: with fewer than before, the wave runs home. */
	size: number;
	/** The series on the shelf. A card that is not one of them is on its way out. */
	ids: ReadonlySet<number>;
	/** Only a shelf that changed by the filter gets a wave: a tab has a way of its own. */
	deal: Deal;
	children: ReactNode;
};

/** The part of the shelf in the window when the wave starts, in its own pixels. */
type Wave = { id: number; top: number; width: number; height: number; run: WaveRun };

/** A dither cell, in CSS pixels. */
const CELL = 4;
/** It comes in at the edge of the shelf, however far above it the choice is. Else it would be half over before you see it. */
const EDGE = 28;
/** It moves up to this many cards. */
const MOST = 60;
/** How long a card takes to fall apart, and to be printed, in seconds. A new one waits until the old one is thin. */
const OUT_SECONDS = 0.24;
const IN_SECONDS = 0.36;
const IN_WAIT = 0.12;
/** A card that goes to another row is there by now. */
const MOVED_SECONDS = 0.42;

/** What was pressed: the choice, or the strip of the filter when the choice is gone with the press. */
function sourceOf(): DOMRect | undefined {
	const pressed = document.activeElement;
	const from = pressed && pressed !== document.body ? pressed : document.querySelector("[data-drawers]");
	return from?.getBoundingClientRect();
}

/** The row every card of the shelf stands in, whatever is moving it. One on its way out has none: it may come back before it is gone. */
function rowsOf(host: HTMLElement, ids: ReadonlySet<number>): ReadonlyMap<number, number> {
	const cards = [...host.querySelectorAll<HTMLElement>("[data-flow-card]")].filter((card) => ids.has(Number(card.dataset.flowCard)));
	return new Map(cards.map((card) => [Number(card.dataset.flowCard), card.offsetTop + (card.parentElement?.offsetTop ?? 0)]));
}

/**
 * What the wave does to the cards in the window as it comes by: the ones that leave fall apart into dots, the new ones are printed out of them, and
 * the ones that stay bob. One that goes to another row is printed there too: it would fly over the others on its way.
 */
function wash(
	host: HTMLElement,
	wave: Omit<Wave, "id">,
	box: DOMRect,
	ids: ReadonlySet<number>,
	before: ReadonlyMap<number, number>,
	now: ReadonlyMap<number, number>,
): void {
	const { run, top } = wave;
	const cards = [...host.querySelectorAll<HTMLElement>("[data-flow-card]")]
		.map((card) => ({ card, id: Number(card.dataset.flowCard), at: card.getBoundingClientRect() }))
		.filter(({ at }) => at.bottom > 0 && at.top < window.innerHeight);
	for (const { card, id, at } of cards.slice(0, MOST)) {
		const [x, y] = [at.left - box.left + at.width / 2, at.top - box.top - top + at.height / 2];
		const delay = waveDelay(x, y, run);
		const stays = ids.has(id);
		// One that is on its way out must not take a press.
		card.style.pointerEvents = stays ? "" : "none";
		if (!stays) dissolve(card, { to: "gone", delay, seconds: OUT_SECONDS });
		else if (!before.has(id)) dissolve(card, { to: "here", delay: delay + IN_WAIT, seconds: IN_SECONDS });
		else if (before.get(id) !== now.get(id)) dissolve(card, { to: "here", from: "gone", delay: Math.max(delay + IN_WAIT, MOVED_SECONDS), seconds: IN_SECONDS });
		// Its place on the shelf is Motion's already, so what is in it moves.
		else if (card.firstElementChild) animate(card.firstElementChild, { y: [0, -7, 2, 0] }, { duration: 0.5, delay, ease: "easeInOut" });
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
 * Sends a wave over the shelf each time a choice of the filter changes (D-85, D-86): it goes out from what you pressed, and the shelf changes where
 * it comes by. Taking a choice off lets it run home. Typing in *Find* sends none, and neither does reduced motion.
 *
 * @example
 * ```tsx
 * <ShelfWave filter="genre=Drama" size={1} ids={ids} deal="wave"><ShelfGrid … /></ShelfWave>
 * ```
 */
export default function ShelfWave({ filter, size, ids, deal, children }: ShelfWaveProps): ReactNode {
	// Refs
	const hostRef = useRef<HTMLDivElement>(null);
	const lastRef = useRef<{ filter: string; size: number; rows: ReadonlyMap<number, number> }>({ filter, size, rows: new Map() });

	// State
	const [wave, setWave] = useState<Wave | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	// Before the paint, so the wave starts with the new shelf and not a frame after it.
	useLayoutEffect(() => {
		const last = lastRef.current;
		const host = hostRef.current;
		const rows = host ? rowsOf(host, ids) : new Map<number, number>();
		lastRef.current = { filter, size, rows };
		if (last.filter === filter || deal !== "wave" || !host || reduce) return;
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
		const next = { top, width: box.width, height, run };
		setWave((now) => ({ id: (now?.id ?? 0) + 1, ...next }));
		wash(host, next, box, ids, last.rows, rows);
	}, [filter, size, ids, deal, reduce]);

	return (
		<div ref={hostRef} className="relative">
			{children}
			{wave && <Water key={wave.id} wave={wave} onEnd={(id): void => setWave((now) => (now?.id === id ? null : now))} />}
		</div>
	);
}
