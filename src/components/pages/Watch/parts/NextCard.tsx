import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import useShield from "@/utils/hooks/useShield.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { PlayIcon } from "@phosphor-icons/react";
import { RING } from "./RoundButton.tsx";

import type { UpNext } from "../utils/useAutoPlay.ts";
import type { ReactNode } from "react";

type NextCardProps = UpNext & {
	/** Of what plays now. */
	seriesId: number | null;
	/** In picture in picture there is only room for the essentials. */
	small?: boolean;
	onPlay: () => void;
	onCancel: () => void;
	className?: string;
};

/** *Play now* with the seconds that are left, and *Cancel*. */
function NextButtons({ asks, leftS, className, onPlay, onCancel }: Pick<NextCardProps, "asks" | "leftS" | "className" | "onPlay" | "onCancel">): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const starts = leftS === null ? t("watch.next.play") : t("watch.next.in", { n: Math.ceil(leftS) });

	return (
		<div className={cn("flex items-center gap-2", className)}>
			<button
				type="button"
				onClick={onPlay}
				className={`${RING} inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13.5px] font-semibold whitespace-nowrap text-black tabular-nums`}
			>
				<PlayIcon aria-hidden weight="fill" className="size-4" />
				{asks ? t("watch.next.goOn") : starts}
			</button>
			{(leftS !== null || asks) && (
				<button type="button" onClick={onCancel} className={`${RING} h-9 rounded-full px-3.5 text-[13.5px] font-medium whitespace-nowrap hover:bg-white/15`}>
					{t(asks ? "watch.next.stop" : "watch.next.cancel")}
				</button>
			)}
		</div>
	);
}

/**
 * What comes next (F43): how long until it starts by itself, *Play now* and *Cancel*, or the question whether someone still watches.
 *
 * @example
 * ```tsx
 * <NextCard seriesId={4} unit={next} missing={null} leftS={8} asks={false} onPlay={play} onCancel={cancel} />
 * ```
 */
export default function NextCard({ seriesId, unit, missing, leftS, asks, small = false, onPlay, onCancel, className }: NextCardProps): ReactNode {
	// Hooks
	const t = useT();
	const shield = useShield("anime");
	const reduce = Boolean(useReducedMotion());

	// Constants
	const label = unitLabel(unit, t);
	// One of the queue can be from anywhere in its series; any other is the one to go on with.
	const title = shield.titleOf({ ...unit, seriesId: unit.of?.seriesId ?? seriesId ?? 0, seen: false, next: !unit.of?.queued });
	const name = unit.of ? `${unit.of.title} · ${label}` : label;

	return (
		<m.section
			data-watch-next
			exit={{ opacity: 0 }}
			animate={{ opacity: 1, y: 0 }}
			aria-label={t("watch.next.card")}
			initial={{ opacity: 0, y: reduce ? 0 : 10 }}
			className={cn("rounded-2xl border border-white/15 bg-black/88 text-white shadow-xl", small ? "p-2.5" : "w-80 p-4", className)}
		>
			{/* Said once: the seconds change all the time. */}
			<p role="status" className="m-0 text-[12.5px] text-white/75">
				{asks ? t("watch.next.still") : t(unit.of?.queued ? "queue.next.is" : "watch.next.is")}
			</p>
			<p className={cn("m-0 mt-0.5 font-semibold", small ? "text-[13px]" : "text-[15px]")}>
				{name}
				{!small && title && <span className="mt-0.5 block truncate text-[13px] font-normal text-white/80">{title}</span>}
			</p>
			{missing !== null && <p className="m-0 mt-1 text-[12.5px] leading-snug text-amber-200">{t("watch.next.missing", { n: missing })}</p>}
			<NextButtons asks={asks} leftS={leftS} className={small ? "mt-2" : "mt-3"} onPlay={onPlay} onCancel={onCancel} />
		</m.section>
	);
}
