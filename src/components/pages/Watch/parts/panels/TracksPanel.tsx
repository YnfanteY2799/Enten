import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import DelayRow from "./DelayRow.tsx";
import SubtitleLook from "./SubtitleLook.tsx";
import PanelSwitch from "./PanelSwitch.tsx";
import PanelChoices from "../PanelChoices.tsx";
import { trackName } from "../../utils/words.ts";
import { PanelTitle } from "../WatchPanel.tsx";

import type { PlayerAction, WatchState, WatchTrack } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type TracksPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
};

/** No track: subtitles off. */
const OFF = 0;

/**
 * *Subtitles & audio*: what the file has, and which of it plays.
 *
 * @example
 * ```tsx
 * <TracksPanel state={state} act={act} />
 * ```
 */
export default function TracksPanel({ state: { tracks, seriesId, delays }, act }: TracksPanelProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;
	const { value: prefs } = useSettingsSlice("player.subtitles");

	// Functions
	function part(kind: WatchTrack["kind"]): ReactNode {
		const here = tracks.filter((track) => track.kind === kind);
		const options = here.map((track) => ({ value: track.id, label: trackName(track, words) }));
		if (here.length === 0) return <p className="m-0 px-2.5 py-1 text-white/70">{t(`watch.${kind}.none`)}</p>;
		return (
			<PanelChoices
				label={t(`watch.${kind}`)}
				value={here.find(({ selected }) => selected)?.id ?? OFF}
				onChange={(id): void => act({ do: kind, track: id === OFF ? null : id })}
				options={kind === "subs" ? [...options, { value: OFF, label: t("watch.subs.off") }] : options}
			/>
		);
	}

	return (
		<>
			<PanelTitle>{t("watch.subs")}</PanelTitle>
			{part("subs")}
			{tracks.some(({ kind }) => kind === "subs") && (
				<>
					<DelayRow of="subs" stepMs={prefs.stepMs} ms={delays.subs} onlyHere={delays.onlyHere} act={act} />
					{seriesId !== null && <PanelSwitch label={t("watch.delay.only")} checked={delays.onlyHere} onChange={(on): void => act({ do: "onlyhere", on })} />}
					<SubtitleLook act={act} />
				</>
			)}
			<PanelTitle>{t("watch.audio")}</PanelTitle>
			{part("audio")}
			<p className="mt-4 mb-0 text-[12.5px] text-pretty text-white/70">{t(seriesId !== null ? "watch.tracks.series" : "watch.tracks.video")}</p>
		</>
	);
}
