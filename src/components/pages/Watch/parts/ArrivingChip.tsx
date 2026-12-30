import { CheckCircleIcon, CloudArrowDownIcon, HourglassMediumIcon, PauseCircleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { RING } from "./RoundButton.tsx";

import type { Arriving } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/** What to say of a download that plays. The first thing that stands in the way counts. */
export function arrivingWord({ stage, keepsUp, fraction }: Arriving): "arriving" | "paused" | "checking" | "slow" | "here" {
	// The rest of a pack still arrives.
	if (stage !== "checking" && fraction >= 1) return "here";
	return stage === "arriving" && keepsUp === false ? "slow" : stage;
}

const ICONS = { arriving: CloudArrowDownIcon, paused: PauseCircleIcon, checking: CheckCircleIcon, here: CheckCircleIcon, slow: HourglassMediumIcon } as const;

/**
 * How much of the video is here, at the top of the Watch page. A click says more.
 *
 * @example
 * ```tsx
 * <ArrivingChip arriving={state.arriving} onClick={openInfo} />
 * ```
 */
export default function ArrivingChip({ arriving, onClick }: { arriving: Arriving; onClick: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const word = arrivingWord(arriving);
	const Glyph = ICONS[word];
	const waits = word === "paused" || word === "slow";

	return (
		<button
			type="button"
			onClick={onClick}
			data-watch-arriving={word}
			className={cn(
				`${RING} inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold tabular-nums`,
				waits ? "bg-amber-950/85 text-amber-100 hover:bg-amber-900" : "bg-sky-950/85 text-sky-100 hover:bg-sky-900",
			)}
		>
			<Glyph aria-hidden weight="fill" className="size-4" />
			{t(`watch.arriving.${word}`, { percent: Math.floor(arriving.fraction * 100) })}
		</button>
	);
}
