import { sideOf, type Deal } from "./deal.ts";
import { quickChoices } from "./shelf.ts";
import { WAVE_SECONDS } from "./wave.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { PointerEvent } from "react";
import type { Variants } from "motion/react";

/** The panel under the card: moved to the side when it would leave the shelf, and up by `lift` when it would leave the window. */
export type Side = "start" | "center" | "end";
export type Spot = { side: Side; lift: number };
export const SIDE_CLASS: Record<Side, string> = { start: "left-0", center: "left-1/2 -translate-x-1/2", end: "right-0" };
/** How high the panel is with air under it, and what a name on top adds. */
export const PANEL_ROOM = 194;
export const NAME_ROOM = 30;
/** Five shelves to pick from need more room than four. */
export const panelWidth = ({ status }: LibraryItem): number => (quickChoices(status).length > 4 ? 384 : 304);

/**
 * Dealt from the side of the tab you went to, or up from below. A card that leaves drops off the shelf. With a wave it stays where it is: the wave
 * takes it apart or prints it (`ShelfWave`), and it only goes once that is over.
 */
export const DEAL: Variants = {
	away: (deal: Deal) => (deal === "wave" ? { opacity: 1 } : { opacity: 0, x: sideOf(deal) * 70, y: deal === "below" ? 34 : 0, rotate: sideOf(deal) * 4 }),
	here: { opacity: 1, x: 0, y: 0, rotate: 0 },
	gone: (deal: Deal) =>
		deal === "wave"
			? { opacity: 0, transition: { delay: WAVE_SECONDS + 0.25, duration: 0.01 } }
			: { opacity: 0, x: sideOf(deal) * -26, y: 46, rotate: sideOf(deal) * -3, transition: { duration: 0.26, ease: [0.5, 0, 0.9, 0.5] } },
};

/** Behind the wave, so a place is free before the next card takes it. */
export const GLIDE = { type: "spring", stiffness: 210, damping: 28, delay: 0.14 } as const;

export function follow(card: HTMLElement, event: PointerEvent<HTMLElement>): void {
	const box = card.getBoundingClientRect();
	const x = (event.clientX - box.left) / box.width;
	const y = (event.clientY - box.top) / box.height;
	card.style.setProperty("--px", `${x * 100}%`);
	card.style.setProperty("--py", `${y * 100}%`);
	card.style.setProperty("--ry", String((x - 0.5) * 26));
	card.style.setProperty("--rx", String((0.5 - y) * 18));
}

export function spotFor(card: HTMLElement, width: number, height: number): Spot {
	const box = card.getBoundingClientRect();
	const shelf = (card.parentElement ?? card).getBoundingClientRect();
	const middle = box.left + box.width / 2;
	const floor = document.getElementById("enten-main")?.getBoundingClientRect().bottom ?? window.innerHeight;
	const lift = Math.min(Math.max(0, box.bottom + height - floor), box.height);
	if (middle - width / 2 < shelf.left) return { side: "start", lift };
	return { side: middle + width / 2 > shelf.right ? "end" : "center", lift };
}
