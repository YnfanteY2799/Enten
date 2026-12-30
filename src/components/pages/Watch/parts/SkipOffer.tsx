import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FastForwardIcon } from "@phosphor-icons/react";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { RING } from "./RoundButton.tsx";

import type { SkipMark } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type SkipOfferProps = { mark: SkipMark; onSkip: () => void; onRefuse: () => void; className?: string };

/**
 * *Skip opening* while it plays (F42). One that Enten found by its sound comes as a question the first time in a series.
 *
 * @example
 * ```tsx
 * <SkipOffer mark={mark} onSkip={skip} onRefuse={refuse} />
 * ```
 */
export default function SkipOffer({ mark: { type, confirmed }, onSkip, onRefuse, className }: SkipOfferProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const skip = (
		<button
			type="button"
			onClick={onSkip}
			className={cn(
				RING,
				"inline-flex items-center gap-2 rounded-full bg-white font-semibold whitespace-nowrap text-black",
				confirmed ? "h-11 px-5 text-[14.5px] shadow-xl" : "h-9 px-4 text-[13.5px]",
			)}
		>
			<FastForwardIcon aria-hidden weight="fill" className={confirmed ? "size-4.5" : "size-4"} />
			{t(confirmed ? "watch.skip" : "watch.found.yes", { type })}
		</button>
	);

	return (
		<m.div
			data-watch-skip
			exit={{ opacity: 0 }}
			animate={{ opacity: 1, y: 0 }}
			initial={{ opacity: 0, y: reduce ? 0 : 10 }}
			className={cn("absolute bottom-32 z-10", className)}
		>
			{confirmed ? (
				skip
			) : (
				<section aria-label={t("watch.found.ask", { type })} className="w-80 rounded-2xl border border-white/15 bg-black/88 p-4 text-white shadow-xl">
					<p role="status" className="m-0 text-[15px] font-semibold">
						{t("watch.found.ask", { type })}
					</p>
					<p className="m-0 mt-0.5 text-[12.5px] text-pretty text-white/75">{t("watch.found.why")}</p>
					<div className="mt-3 flex items-center gap-2">
						{skip}
						<button
							type="button"
							onClick={onRefuse}
							className={`${RING} h-9 rounded-full px-3.5 text-[13.5px] font-medium whitespace-nowrap hover:bg-white/15`}
						>
							{t("watch.found.no")}
						</button>
					</div>
				</section>
			)}
		</m.div>
	);
}
