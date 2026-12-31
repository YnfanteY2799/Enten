import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { delayText } from "../../utils/words.ts";
import RoundButton, { PILL } from "../RoundButton.tsx";
import { PanelTitle } from "../WatchPanel.tsx";

import type { PlayerAction } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type DelayRowProps = {
	of: "audio" | "subs";
	/** More: later than the picture. */
	ms: number;
	stepMs: number;
	/** Who gets it the next time. `fitted`: only these subtitles, in this video. */
	kept: "series" | "episode" | "video" | "fitted";
	act: (action: PlayerAction) => void;
};

/**
 * Sound or subtitles that come too early or too late: a step at a time, and back to none.
 *
 * @example
 * ```tsx
 * <DelayRow of="subs" ms={state.delays.subs} stepMs={100} kept="series" act={act} />
 * ```
 */
export default function DelayRow({ of, ms, stepMs, kept, act }: DelayRowProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Functions
	function set(next: number): void {
		act({ do: "delay", of, ms: next });
	}

	return (
		<>
			<PanelTitle>{t(`watch.delay.${of}`)}</PanelTitle>
			<div className="flex items-center gap-2">
				<RoundButton icon={MinusIcon} label={t("watch.delay.earlier")} onClick={(): void => set(ms - stepMs)} className="size-9 border border-white/20" />
				<output className="min-w-18 text-center font-mono tabular-nums">{delayText(ms, locale)}</output>
				<RoundButton icon={PlusIcon} label={t("watch.delay.later")} onClick={(): void => set(ms + stepMs)} className="size-9 border border-white/20" />
				<span className="flex-1" />
				{ms !== 0 && kept !== "fitted" && (
					<button type="button" className={PILL} onClick={(): void => set(0)}>
						{t("watch.delay.none")}
					</button>
				)}
			</div>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{`${t(`watch.delay.${of}.hint`)} ${t(`watch.delay.kept.${kept}`)}`}</p>
		</>
	);
}
