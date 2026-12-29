import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon, ArrowsOutSimpleIcon, PauseIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { m, useTransform, type MotionValue } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import RoundButton from "./RoundButton.tsx";

type PipViewProps = {
	title: string;
	paused: boolean;
	durationS: number | null;
	position: MotionValue<number>;
	/** The pointer moved a moment ago, or it is paused. */
	shown: boolean;
	onToggle: () => void;
	onJump: (by: number) => void;
	/** Back to the whole window. */
	onWhole: () => void;
	onClose: () => void;
};

/** Further than that it is no press any more. */
const MOVED_PX = 4;

/**
 * What lies over the video in picture in picture (F123): the window has no frame then, so the picture itself moves it.
 *
 * @example
 * ```tsx
 * <PipView title="Frieren" paused={false} durationS={1440} position={position} shown onToggle={toggle} onJump={jump} onWhole={whole} onClose={back} />
 * ```
 */
export default function PipView({ title, paused, durationS, position, shown, onToggle, onJump, onWhole, onClose }: PipViewProps): ReactNode {
	// Refs
	const from = useRef<{ x: number; y: number } | null>(null);

	// Hooks
	const t = useT();
	const part = useTransform(position, (now) => (durationS ? Math.min(1, now / durationS) : 0));

	// Functions
	function move({ clientX, clientY }: PointerEvent): void {
		if (!from.current || Math.hypot(clientX - from.current.x, clientY - from.current.y) < MOVED_PX) return;
		from.current = null;
		// Windows takes the pointer from here, so it never comes up on the page.
		void getCurrentWindow()
			.startDragging()
			.catch(() => undefined);
	}

	return (
		<div data-watch-pip className="absolute inset-0">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: Space does the same, and so does the button in the middle. */}
			<div
				onDoubleClick={onWhole}
				onPointerMove={move}
				className="absolute inset-0"
				onPointerDown={({ button, clientX, clientY }): void => {
					if (button === 0) from.current = { x: clientX, y: clientY };
				}}
				onPointerUp={(): void => {
					if (from.current) onToggle();
					from.current = null;
				}}
			/>
			<div
				inert={!shown}
				className={cn(
					"pointer-events-none absolute inset-0 flex flex-col justify-between bg-linear-to-b from-black/70 via-transparent to-black/70 transition-opacity duration-150 motion-reduce:transition-none",
					!shown && "opacity-0",
				)}
			>
				<div className="flex items-center gap-1 p-2 *:pointer-events-auto">
					<h1 className="pointer-events-none! m-0 min-w-0 flex-1 truncate ps-1.5 text-[13px] font-semibold [text-shadow:0_1px_4px_rgb(0_0_0/.8)]">{title}</h1>
					<RoundButton icon={ArrowsOutSimpleIcon} label={t("watch.pip.whole")} onClick={onWhole} className="size-8 bg-black/50" />
					<RoundButton icon={XIcon} label={t("watch.pip.close")} onClick={onClose} className="size-8 bg-black/50" />
				</div>
				<div className="flex items-center justify-center gap-2 pb-3 *:pointer-events-auto">
					<RoundButton icon={ArrowCounterClockwiseIcon} label={t("watch.jump.back")} onClick={(): void => onJump(-10)} className="size-9 bg-black/50" />
					<RoundButton
						icon={paused ? PlayIcon : PauseIcon}
						label={t(paused ? "watch.play" : "watch.pause")}
						onClick={onToggle}
						className="size-11 bg-black/60"
					/>
					<RoundButton icon={ArrowClockwiseIcon} label={t("watch.jump.on")} onClick={(): void => onJump(10)} className="size-9 bg-black/50" />
				</div>
			</div>
			<div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/25">
				<m.div style={{ scaleX: part }} className="h-full origin-left bg-primary" />
			</div>
		</div>
	);
}
