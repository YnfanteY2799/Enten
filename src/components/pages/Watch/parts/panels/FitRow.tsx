import { WaveformIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL } from "../RoundButton.tsx";

import type { ReactNode } from "react";

type FitRowProps = {
	/** The subtitles that are shown were fitted. */
	fitted: boolean;
	busy: boolean;
	onFit: () => void;
	onUnfit: () => void;
};

/**
 * *Fit to the sound*, for subtitles that come too early or too late, and the way back.
 *
 * @example
 * ```tsx
 * <FitRow fitted={state.delays.fitted} busy={busy} onFit={fit} onUnfit={unfit} />
 * ```
 */
export default function FitRow({ fitted, busy, onFit, onUnfit }: FitRowProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-watch-fit className="mt-3">
			<button
				type="button"
				disabled={busy}
				onClick={fitted ? onUnfit : onFit}
				className={cn(PILL, "inline-flex items-center gap-2", busy && "opacity-80 hover:bg-transparent")}
			>
				{busy ? (
					<span aria-hidden className="size-3.5 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
				) : (
					!fitted && <WaveformIcon aria-hidden className="size-4" />
				)}
				{t(busy ? "watch.fit.busy" : fitted ? "watch.fit.undo" : "watch.fit")}
			</button>
			<p role="status" className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">
				{t(busy ? "watch.fit.busy.hint" : fitted ? "watch.fit.fitted" : "watch.fit.hint")}
			</p>
		</div>
	);
}
