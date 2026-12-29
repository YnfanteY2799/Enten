import { clockText } from "@/components/session/utils/players.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { PILL } from "../RoundButton.tsx";

import type { WatchState } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * *Repeat a part* (A-B): one button for A, then B, then off. It does what L does.
 *
 * @example
 * ```tsx
 * <LoopRow loop={state.loop} onNext={loop} />
 * ```
 */
export default function LoopRow({ loop: { fromS, toS }, onNext }: { loop: WatchState["loop"]; onNext: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<PanelTitle>{t("watch.loop")}</PanelTitle>
			<div className="flex min-h-9 items-center gap-3">
				<span className="min-w-0 flex-1 text-pretty text-white/80 tabular-nums">
					{fromS === null
						? t("watch.loop.none")
						: toS === null
							? t("watch.loop.from", { at: clockText(fromS) })
							: t("watch.loop.on", { from: clockText(fromS), to: clockText(toS) })}
				</span>
				<button type="button" onClick={onNext} className={PILL}>
					{t(fromS === null ? "watch.loop.a" : toS === null ? "watch.loop.b" : "watch.loop.off")}
				</button>
			</div>
		</>
	);
}
