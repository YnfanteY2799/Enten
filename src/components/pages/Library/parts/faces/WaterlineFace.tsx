import { drawnProgress } from "../../utils/shelf.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { countText } from "../../utils/words.ts";
import { bakeWater } from "../../utils/bake.ts";
import { useEffect, useRef, type ReactNode } from "react";
import { useInView } from "motion/react";
import useWater from "../../utils/useWater.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { LibraryItem } from "@/api/Library/index.ts";

/** How far from the window the water is made ready. */
const NEAR = "500px";

/** Where the two bubbles start, by series. */
const bubbleAt = (seriesId: number, index: number): string => `${18 + ((seriesId * 31 + index * 37) % 64)}%`;

/** The water over what is left of a series: the cover broken by ripples, light from above, two waves and bubbles. */
export function Sea({ item }: { item: LibraryItem }): ReactNode {
	// Refs
	const seaRef = useRef<HTMLSpanElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	/** What the page scrolls in: a margin only counts from its edges. */
	const pageRef = useRef<HTMLElement | null>(document.getElementById("enten-main"));

	// Hooks
	const near = useInView(seaRef, { root: pageRef, margin: NEAR });
	useWater(seaRef, item.seriesId);

	// Constants
	const { cover, seriesId } = item;

	// Effects
	// The cover above it is the same address, so this one comes from the cache. Far from the window it is let go: five hundred of them do not
	// fit in memory.
	useEffect(() => {
		const canvas = canvasRef.current;
		if (cover === null || !near || !canvas) return undefined;
		let gone = false;
		const picture = new Image();
		picture.referrerPolicy = "no-referrer";
		picture.src = cover;
		picture
			.decode()
			.then(() => {
				if (!gone) bakeWater(canvas, picture);
			})
			// Without a picture the water keeps its colour.
			.catch(() => undefined);
		return (): void => {
			gone = true;
			canvas.width = 0;
		};
	}, [cover, near]);

	return (
		<span ref={seaRef} aria-hidden className="absolute inset-0">
			<span data-water="sea" className="lib-sea">
				<span className="lib-deep">
					<canvas ref={canvasRef} data-water="sway" />
					<span data-water="rays" className="lib-rays" />
				</span>
				<span data-water="far" className="lib-edge" />
				<span data-water="edge" className="lib-edge" />
				<span data-water="bubble" className="lib-bubble" style={{ left: bubbleAt(seriesId, 0) }} />
				<span data-water="bubble" className="lib-bubble" style={{ left: bubbleAt(seriesId, 1) }} />
			</span>
		</span>
	);
}

/** *Waterline* 水: what you watched is above the water, the rest is under it. It always moves (D-80). */
export default function WaterlineFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const over = drawnProgress(item) === 1;

	return (
		<>
			<span className="lib-pic isolate">
				<ShelfPicture item={item} className="size-full" />
				{!over && show.includes("progress") && <Sea item={item} />}
				<CountFlag item={item} badge={badge} />
				{!over && !compact && show.includes("progress") && (
					<span className="absolute right-2 bottom-2 text-[12px] font-bold text-white tabular-nums [text-shadow:0_1px_4px_#000]">{countText(item, t)}</span>
				)}
			</span>
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
