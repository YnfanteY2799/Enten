import { clockText } from "@/components/session/utils/players.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import RoundButton, { RING } from "./RoundButton.tsx";
import { m, useTransform, type MotionValue } from "motion/react";
import { useEffect, type ReactNode } from "react";
import SeekBar from "./SeekBar.tsx";
import {
	ArrowClockwiseIcon,
	ArrowCounterClockwiseIcon,
	ArrowLineDownRightIcon,
	ArrowSquareOutIcon,
	CameraIcon,
	ClosedCaptioningIcon,
	CornersInIcon,
	CornersOutIcon,
	GaugeIcon,
	InfoIcon,
	MagicWandIcon,
	PauseIcon,
	PictureInPictureIcon,
	PlayIcon,
	QueueIcon,
	ShieldCheckIcon,
	SkipForwardIcon,
	SpeakerHighIcon,
	SpeakerXIcon,
	type Icon,
} from "@phosphor-icons/react";

import type { Part } from "../utils/useCapture.ts";
import type { WatchState } from "@/api/Player/index.ts";

export type PanelId = "episodes" | "subs" | "sound" | "playback" | "capture" | "anime4k" | "elsewhere" | "safety" | "info" | "keys" | "lines";

/** In the order of RC-19. *Sound* opens from the volume, *Keys* with `?` and from *Playback*, *All the lines* with T and from *Subtitles & audio*. */
const TOOLS: ReadonlyArray<[PanelId, Icon]> = [
	["episodes", QueueIcon],
	["subs", ClosedCaptioningIcon],
	["playback", GaugeIcon],
	["capture", CameraIcon],
	["anime4k", MagicWandIcon],
	["elsewhere", ArrowSquareOutIcon],
	["safety", ShieldCheckIcon],
	["info", InfoIcon],
];

/** The toasts stand over the seek bar, not on the buttons. */
const TOAST_LIFT = "5.25rem";

type WatchControlsProps = {
	state: WatchState;
	position: MotionValue<number>;
	panel: PanelId | null;
	/** The part that is marked for a clip. */
	part: Part;
	/** The spoiler shield counts for what plays (F46). */
	shielded: boolean;
	/** `null`: there is no next one here. */
	onNext: (() => void) | null;
	fullscreen: boolean;
	onSeek: (toS: number) => void;
	onJump: (by: number) => void;
	onToggle: () => void;
	onPanel: (panel: PanelId) => void;
	onFullscreen: () => void;
	onPip: () => void;
	/** The mini-player, beside the rest of Enten. */
	onMini: () => void;
};

type VolumeButtonProps = { volume: number; muted: boolean; open: boolean; onOpen: () => void };

/** How loud it is, and the way to *Sound*. */
function VolumeButton({ volume, muted, open, onOpen }: VolumeButtonProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const silent = muted || volume === 0;

	return (
		<button
			type="button"
			data-tool="sound"
			aria-pressed={open}
			onClick={onOpen}
			aria-label={t("watch.sound.open", { percent: silent ? 0 : Math.round(volume) })}
			className={`${RING} ms-2 inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 hover:bg-white/15 ${open ? "bg-white/20" : ""}`}
		>
			{silent ? <SpeakerXIcon aria-hidden className="size-5" /> : <SpeakerHighIcon aria-hidden className="size-5" />}
			<span aria-hidden className={cn("font-mono text-[12.5px] tabular-nums", !muted && volume > 100 && "font-semibold text-amber-300")}>
				{muted ? 0 : Math.round(volume)}%
			</span>
		</button>
	);
}

/**
 * The bottom of the Watch page: the seek bar and the buttons.
 *
 * @example
 * ```tsx
 * <WatchControls state={state} position={position} panel={null} part={part} shielded={false} fullscreen={false} onNext={next} onSeek={seek} onJump={jump} onToggle={toggle} onPanel={open} onFullscreen={full} onPip={pip} onMini={mini} />
 * ```
 */
export default function WatchControls(props: WatchControlsProps): ReactNode {
	// Props
	const { state, position, panel, part, shielded, onNext, fullscreen, onSeek, onJump, onToggle, onPanel, onFullscreen, onPip, onMini } = props;
	const { paused, durationS, volume, muted, marks, chapters, loop, seriesId, fileId, arriving } = state;

	// Hooks
	const t = useT();
	const clock = useTransform(position, (now) => clockText(now));

	// Constants
	const tools = TOOLS.filter(([id]) => (id === "episodes" ? seriesId !== null : id === "elsewhere" ? fileId !== null : true));

	// Effects
	useEffect(() => {
		document.documentElement.style.setProperty("--toast-lift", TOAST_LIFT);
		return (): void => void document.documentElement.style.removeProperty("--toast-lift");
	}, []);

	return (
		<div className="px-6 pt-10 pb-5">
			{durationS !== null && durationS > 0 && (
				<SeekBar
					key={fileId}
					shielded={shielded}
					position={position}
					durationS={durationS}
					fileId={fileId}
					marks={marks}
					chapters={chapters}
					loop={loop}
					part={part}
					arrived={arriving?.parts}
					onSeek={onSeek}
				/>
			)}
			<div className="flex items-center gap-1">
				<button
					type="button"
					onClick={onToggle}
					title={t(paused ? "watch.play" : "watch.pause")}
					aria-label={t(paused ? "watch.play" : "watch.pause")}
					className={`${RING} me-1 grid size-11 shrink-0 place-items-center rounded-full bg-white text-black`}
				>
					{paused ? <PlayIcon aria-hidden weight="fill" className="size-5" /> : <PauseIcon aria-hidden weight="fill" className="size-5" />}
				</button>
				<RoundButton icon={ArrowCounterClockwiseIcon} label={t("watch.jump.back")} onClick={(): void => onJump(-10)} />
				<RoundButton icon={ArrowClockwiseIcon} label={t("watch.jump.on")} onClick={(): void => onJump(10)} />
				{durationS !== null && (
					<span className="ms-1 font-mono text-[13px] whitespace-nowrap tabular-nums">
						<m.span>{clock}</m.span>
						<span className="max-[900px]:hidden"> / {clockText(durationS)}</span>
					</span>
				)}
				<VolumeButton volume={volume} muted={muted} open={panel === "sound"} onOpen={(): void => onPanel("sound")} />
				<span className="flex-1" />
				{tools.map(([id, icon]) => (
					<RoundButton
						key={id}
						icon={icon}
						pressed={panel === id}
						label={t(`watch.panel.${id}`)}
						onClick={(): void => onPanel(id)}
						// In a small window the badge at the top is enough.
						className={id === "safety" ? "max-[900px]:hidden" : undefined}
					/>
				))}
				{seriesId !== null && <RoundButton icon={SkipForwardIcon} label={t("watch.next")} disabled={onNext === null} onClick={(): void => onNext?.()} />}
				<RoundButton icon={ArrowLineDownRightIcon} label={t("watch.mini")} onClick={onMini} />
				<RoundButton icon={PictureInPictureIcon} label={t("watch.pip")} onClick={onPip} />
				<RoundButton icon={fullscreen ? CornersInIcon : CornersOutIcon} label={t(fullscreen ? "watch.window" : "watch.fullscreen")} onClick={onFullscreen} />
			</div>
		</div>
	);
}
