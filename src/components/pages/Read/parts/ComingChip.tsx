import { CheckCircleIcon, CloudArrowDownIcon, PauseCircleIcon } from "@phosphor-icons/react";
import { cn, formatSpeed, ipcMessage } from "@/utils/functions/helpers.ts";
import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { torrentStartNow } from "@/api/Torrents/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { ReaderArriving } from "@/api/Reader/index.ts";
import type { ReactNode } from "react";

const LOOK = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap tabular-nums";

/**
 * How much of what is read is here, at the top of the reader (F120). When its download is paused, a click lets it go on.
 *
 * @example
 * ```tsx
 * <ComingChip arriving={arriving} />
 * ```
 */
export default function ComingChip({ arriving }: { arriving: ReaderArriving }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { stage, bps, torrentId } = arriving;
	const percent = Math.floor(arriving.fraction * 100);

	// Functions
	async function resume(): Promise<void> {
		try {
			await torrentStartNow(torrentId);
		} catch (cause) {
			showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	if (stage === "paused")
		return (
			<button
				type="button"
				data-read-arriving={stage}
				onClick={(): void => void resume()}
				aria-label={`${t("watch.arriving.paused", { percent })}. ${t("watch.arriving.resume")}`}
				className={cn(RING, LOOK, "bg-amber-950/85 text-amber-100 hover:bg-amber-900")}
			>
				<PauseCircleIcon aria-hidden weight="fill" className="size-4" />
				{t("watch.arriving.paused", { percent })}
			</button>
		);
	const word = stage === "checking" ? "checking" : percent >= 100 ? "here" : "arriving";
	const Glyph = word === "arriving" ? CloudArrowDownIcon : CheckCircleIcon;
	return (
		<span
			data-read-arriving={word}
			title={word === "arriving" ? t("watch.waits.numbers", { speed: formatSpeed(bps), peers: arriving.peers }) : undefined}
			className={cn(LOOK, "bg-sky-950/85 text-sky-100")}
		>
			<Glyph aria-hidden weight="fill" className="size-4" />
			{t(`watch.arriving.${word}`, { percent })}
		</span>
	);
}
