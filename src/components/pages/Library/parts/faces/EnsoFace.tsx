import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { countText, nextText } from "../../utils/words.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { drawnProgress } from "../../utils/shelf.ts";
import { paintEnso } from "../../utils/ensoInk.ts";
import { StarIcon } from "@phosphor-icons/react";
import ShelfPicture from "../ShelfPicture.tsx";
import { useRef, type ReactNode } from "react";
import CountFlag from "./CountFlag.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { FaceProps } from "../ShelfFace.tsx";

/** Of the width of the card: the middle of the window and how large it is, as `.lib-moon` cuts it. */
const WINDOW = { x: 0.5, y: 0.585, r: 0.365 } as const;
/** Of its height: where the words start. */
const WORDS = 0.72;

/** The ink around the window. It holds still off screen and under reduced motion. */
function EnsoInk({ item, progress }: { item: LibraryItem; progress: number }): ReactNode {
	// Refs
	const timeRef = useRef(0);
	const drawnRef = useRef(-1);
	const colorsRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells<HTMLSpanElement>(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		paint: (image, { canvas, elapsed, rgb }) => {
			const [white, red, wall] = [...(colorsRef.current?.children ?? [])].map((one) => rgb(getComputedStyle(one).color));
			if (!white || !red || !wall) return;
			timeRef.current += elapsed;
			// The brush goes around once when the card comes in, and walks on when you watched one more.
			const from = Math.max(0, drawnRef.current);
			const next = elapsed === 0 ? progress : from + (progress - from) * Math.min(1, elapsed * 3.2);
			drawnRef.current = Math.abs(progress - next) < 0.004 ? progress : next;
			paintEnso(image, {
				white,
				red,
				wall,
				time: timeRef.current,
				progress: drawnRef.current,
				x: cols * WINDOW.x,
				y: cols * WINDOW.y,
				r: cols * WINDOW.r,
				floor: rows * WORDS,
				seed: item.seriesId % 97,
				ink: rgb(getComputedStyle(canvas).color),
			});
		},
	});

	return (
		<span ref={hostRef} aria-hidden className="lib-enso-ink">
			<span ref={colorsRef} hidden>
				<span className="text-[#fff6e6]" />
				<span className="text-[#f2542d]" />
				<span className="text-(--wall)" />
			</span>
			<canvas ref={canvasRef} style={{ width: cols * cell, height: rows * cell }} />
		</span>
	);
}

/**
 * *Enso* 円: the cover through a round window, and around it the circle of a brush, which closes as you get to the end. The koi swims where you
 * are. The window opens when you point at it.
 */
export default function EnsoFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { title, score } = item;
	const along = drawnProgress(item);
	const count = show.includes("count") ? countText(item, words.t) : "";
	const next = show.includes("next") ? nextText(item, words) : "";
	const star = show.includes("score") && score !== null;

	return (
		<span className="lib-pic lib-enso" data-compact={compact}>
			<span className="lib-moon">
				<ShelfPicture item={item} className="size-full" />
			</span>
			<EnsoInk item={item} progress={show.includes("progress") ? along : 0} />
			{(count || star) && (
				<span className="lib-enso-count">
					{count}
					{star && (
						<span className="inline-flex items-center gap-0.5">
							<StarIcon aria-hidden weight="fill" className="size-2.5 text-amber-300" />
							{words.intl.formatNumber(score)}
						</span>
					)}
				</span>
			)}
			<CountFlag item={item} badge={badge} />
			<span className="lib-enso-words">
				<b title={title}>{title}</b>
				{next && !compact && <span className="truncate">{next}</span>}
			</span>
		</span>
	);
}
