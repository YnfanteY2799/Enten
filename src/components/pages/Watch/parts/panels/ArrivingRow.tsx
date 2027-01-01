import { formatSpeed, ipcMessage } from "@/utils/functions/helpers.ts";
import { torrentStartNow } from "@/api/Torrents/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { arrivingWord } from "../../utils/words.ts";
import { PanelRow } from "../WatchPanel.tsx";
import { RING } from "../RoundButton.tsx";

import type { Arriving } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * *File info* of a video that is still being downloaded: how far it is, what that means, and going on when it is paused.
 *
 * @example
 * ```tsx
 * <ArrivingRow arriving={state.arriving} />
 * ```
 */
export default function ArrivingRow({ arriving }: { arriving: Arriving }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const word = arrivingWord(arriving);
	const percent = `${String(Math.floor(arriving.fraction * 100))}%`;

	// Functions
	async function resume(): Promise<void> {
		try {
			await torrentStartNow(arriving.torrentId);
		} catch (cause) {
			showToast({ key: "watch", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	return (
		<div className="mb-3">
			<dl className="m-0">
				<PanelRow name={t("watch.arriving.row")}>
					<span className="tabular-nums">
						{arriving.stage === "arriving" ? [percent, formatSpeed(arriving.bps), t("downloads.row.peers", { count: arriving.peers })].join(" · ") : percent}
					</span>
				</PanelRow>
			</dl>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t(`watch.arriving.${word}.about`)}</p>
			{arriving.stage === "paused" && (
				<button
					type="button"
					onClick={(): void => void resume()}
					className={`${RING} mt-3 h-9 rounded-full bg-white px-4 text-[13px] font-semibold text-black`}
				>
					{t("watch.arriving.resume")}
				</button>
			)}
		</div>
	);
}
