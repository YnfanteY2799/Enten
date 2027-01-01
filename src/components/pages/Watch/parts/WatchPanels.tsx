import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence, type MotionValue } from "motion/react";
import useFit from "../utils/useFit.ts";

import Anime4kPanel from "./panels/Anime4kPanel.tsx";
import ArrivingRow from "./panels/ArrivingRow.tsx";
import CapturePanel from "./panels/CapturePanel.tsx";
import ElsewherePanel from "./panels/ElsewherePanel.tsx";
import EpisodesPanel from "./panels/EpisodesPanel.tsx";
import InfoPanel from "./panels/InfoPanel.tsx";
import KeysPanel from "./panels/KeysPanel.tsx";
import LinesPanel from "./panels/LinesPanel.tsx";
import MarksEditor from "./panels/MarksEditor.tsx";
import PlaybackPanel from "./panels/PlaybackPanel.tsx";
import QueueList from "./panels/QueueList.tsx";
import SafetyPanel from "./panels/SafetyPanel.tsx";
import SoundPanel from "./panels/SoundPanel.tsx";
import TracksPanel from "./panels/TracksPanel.tsx";
import WatchPanel from "./WatchPanel.tsx";

import type { Anime4kPreset, Dialogue, PlayerKind, WatchState } from "@/api/Player/index.ts";
import type { NextUp, Playable } from "../utils/episodes.ts";
import type { Captures } from "../utils/useCapture.ts";
import type { Live } from "../utils/useLive.ts";
import type { PanelId } from "./WatchControls.tsx";
import type { ReactNode, RefObject } from "react";

type WatchPanelsProps = {
	panel: PanelId | null;
	watch: Live;
	units: ReadonlyArray<Playable>;
	/** Of the series, or the name of the file. */
	title: string;
	/** Where the file is and how large, when that is known. */
	file: { path: string | null; bytes: number | null };
	/** How far this video was played. */
	reached: RefObject<number>;
	/** The spoiler shield counts for what plays (F46). */
	shielded: boolean;
	captures: Captures;
	/** *Add subtitles…*, and whether it still adds some. */
	added: { pick: () => Promise<void>; busy: boolean };
	onPanel: (panel: PanelId | null) => void;
	onOpen: (unit: NextUp) => void;
	onLoop: () => void;
	onVolume: (percent: number) => void;
	onDialogue: (level: Dialogue) => void;
	onAnime4k: (preset: Anime4kPreset) => void;
	onOpenIn: (kind: PlayerKind) => void;
};

/** How much of a download is here, and what the file is. */
function AboutFile({ state, file }: { state: WatchState } & Pick<WatchPanelsProps, "file">): ReactNode {
	return (
		<>
			{state.arriving && <ArrivingRow arriving={state.arriving} />}
			<InfoPanel state={state} path={file.path} bytes={file.bytes} />
		</>
	);
}

type EpisodesProps = { state: WatchState; position: MotionValue<number> } & Pick<WatchPanelsProps, "units" | "onOpen">;

/** The queue, the episodes, and where the opening and the ending of this one are. */
function Episodes({ state, position, units, onOpen }: EpisodesProps): ReactNode {
	return (
		<EpisodesPanel seriesId={state.seriesId} units={units} fileId={state.fileId} onOpen={onOpen} before={<QueueList fileId={state.fileId} onOpen={onOpen} />}>
			{state.unitId !== null && <MarksEditor unitId={state.unitId} marks={state.marks} position={position} />}
		</EpisodesPanel>
	);
}

/**
 * The panel that is open at the side of the video.
 *
 * @example
 * ```tsx
 * <WatchPanels panel={panel} watch={watch} units={units} title={title} file={file} … onPanel={setPanel} />
 * ```
 */
export default function WatchPanels(props: WatchPanelsProps): ReactNode {
	// Props
	const { panel, watch, units, title, file, reached, shielded, captures, added, onPanel, onOpen, onLoop, onVolume, onDialogue, onAnime4k, onOpenIn } = props;
	const { state, position, act, seek } = watch;

	// Hooks
	const t = useT();
	const { fit, unfit, busy: fitting } = useFit(watch);

	return (
		<AnimatePresence mode="wait">
			{state && panel && (
				<WatchPanel key={panel} title={t(`watch.panel.${panel}`)} onClose={(): void => onPanel(null)}>
					{panel === "episodes" && <Episodes state={state} units={units} position={position} onOpen={onOpen} />}
					{panel === "subs" && (
						<TracksPanel
							act={act}
							state={state}
							onUnfit={unfit}
							fitting={fitting}
							adding={added.busy}
							onFit={(): void => void fit()}
							onAdd={(): void => void added.pick()}
							onLines={(): void => onPanel("lines")}
						/>
					)}
					{panel === "lines" && (
						<LinesPanel
							state={state}
							onSeek={seek}
							shielded={shielded}
							position={position}
							reached={(): number => reached.current}
							onSubs={(): void => onPanel("subs")}
							onClose={(): void => onPanel(null)}
						/>
					)}
					{panel === "sound" && <SoundPanel state={state} act={act} onVolume={onVolume} onDialogue={onDialogue} />}
					{panel === "playback" && (
						<PlaybackPanel act={act} state={state} onSeek={seek} onLoop={onLoop} position={position} onKeys={(): void => onPanel("keys")} />
					)}
					{panel === "capture" && <CapturePanel captures={captures} series={state.seriesId === null ? null : title} />}
					{panel === "anime4k" && <Anime4kPanel state={state} act={act} onPick={onAnime4k} />}
					{panel === "elsewhere" && <ElsewherePanel onOpen={onOpenIn} />}
					{panel === "safety" && <SafetyPanel arriving={state.arriving !== null} />}
					{panel === "keys" && <KeysPanel />}
					{panel === "info" && <AboutFile state={state} file={file} />}
				</WatchPanel>
			)}
		</AnimatePresence>
	);
}
