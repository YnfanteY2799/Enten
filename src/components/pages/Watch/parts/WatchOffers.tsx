import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";
import SkipOffer from "./SkipOffer.tsx";
import NextCard from "./NextCard.tsx";

import type { ReactNode } from "react";
import type { Skip } from "../utils/useSkip.ts";
import type { AutoPlay } from "../utils/useAutoPlay.ts";
import type { Watch } from "../utils/useWatch.ts";

type WatchOffersProps = {
	watch: Watch;
	skip: Skip;
	autoPlay: AutoPlay;
	pip: boolean;
	/** A panel is open at the side: they stand beside it. */
	beside: boolean;
};

/**
 * What Enten offers over the video: to skip the opening or the ending, and the next episode.
 *
 * @example
 * ```tsx
 * <WatchOffers watch={watch} skip={skip} autoPlay={autoPlay} pip={false} beside={panel !== null} />
 * ```
 */
export default function WatchOffers({ watch: { state }, skip: { mark, skip, refuse }, autoPlay, pip, beside }: WatchOffersProps): ReactNode {
	// Constants
	const side = beside ? "right-[calc(360px+2rem)]" : "right-6";

	return (
		<>
			<AnimatePresence>
				{mark && !pip && <SkipOffer mark={mark} onSkip={skip} onRefuse={refuse} key={mark.confirmed ? "skip" : "ask"} className={side} />}
			</AnimatePresence>
			<AnimatePresence>
				{autoPlay.card && (
					<NextCard
						key="next"
						seriesId={state?.seriesId ?? null}
						small={pip}
						{...autoPlay.card}
						onPlay={autoPlay.play}
						onCancel={autoPlay.cancel}
						className={cn("absolute z-10", pip ? "inset-x-3 bottom-3" : `bottom-32 ${side}`)}
					/>
				)}
			</AnimatePresence>
		</>
	);
}
