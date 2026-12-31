import { isShellSettling } from "@/components/ui/sidebar/utils/shellSettling.ts";

const FPS = 30;
/** After a pause it goes on from where it was, and does not jump. */
const LONGEST = 0.1;

type Draw = (elapsed: number) => void;

const cards = new Set<Draw>();
let frame = 0;
let last = 0;

function tick(clock: number): void {
	frame = requestAnimationFrame(tick);
	// A little early is on time: at 60 Hz every second frame would else be missed now and then.
	if (clock - last < 1000 / FPS - 3 || isShellSettling()) return;
	const elapsed = Math.min(LONGEST, (clock - last) / 1000);
	last = clock;
	for (const draw of cards) draw(elapsed);
}

/**
 * Calls `draw` with the seconds since the last frame, 30 times a second, until the answer is called. All cards share one loop, and without cards there
 * is none. It holds still while the sidebar moves.
 *
 * @example
 * ```ts
 * useEffect(() => everyFrame((elapsed) => paint(elapsed)), []);
 * ```
 */
export function everyFrame(draw: Draw): () => void {
	if (cards.size === 0) frame = requestAnimationFrame(tick);
	cards.add(draw);
	return (): void => {
		cards.delete(draw);
		if (cards.size === 0) cancelAnimationFrame(frame);
	};
}
