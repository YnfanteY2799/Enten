import { animate, type AnimationPlaybackControls } from "motion/react";

/** A tile of the print, in CSS pixels. Its two dots grow until they close: the same print as the dither of the app. */
const TILE = 8;

/** How much of a card is printed, 0 to `TILE`, and what is changing it. */
const prints = new WeakMap<HTMLElement, { level: number; run: AnimationPlaybackControls | null }>();

function print(card: HTMLElement, level: number): void {
	const dot = `conic-gradient(from 270deg at ${level}px ${level}px, #000 90deg, #0000 0)`;
	const half = TILE / 2;
	card.style.mask = level >= TILE ? "" : `${dot} 0 0 / ${TILE}px ${TILE}px, ${dot} ${half}px ${half}px / ${TILE}px ${TILE}px`;
}

/**
 * Prints a card out of dots, or lets it fall apart into them. It goes on from where it is, so a choice that is taken back at once turns it around.
 * `from: "gone"` starts with nothing, for one that is there already.
 *
 * @example
 * ```ts
 * dissolve(card, { to: "gone", delay: 0.2, seconds: 0.24 });
 * ```
 */
export function dissolve(card: HTMLElement, { to, from: start, delay, seconds }: { to: "here" | "gone"; from?: "gone"; delay: number; seconds: number }): void {
	const before = prints.get(card);
	before?.run?.stop();
	const from = start === "gone" ? 0 : (before?.level ?? (to === "here" ? 0 : TILE));
	const end = to === "here" ? TILE : 0;
	const now: { level: number; run: AnimationPlaybackControls | null } = { level: from, run: null };
	prints.set(card, now);
	print(card, from);
	now.run = animate(from, end, {
		delay,
		duration: seconds,
		ease: "linear",
		onUpdate: (value) => {
			const level = Math.round(value);
			if (level === now.level) return;
			now.level = level;
			print(card, level);
		},
		onComplete: () => {
			now.level = end;
			print(card, end);
			if (to === "here") prints.delete(card);
		},
	});
}
