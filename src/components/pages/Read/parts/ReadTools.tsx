import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import {
	ArrowSquareOutIcon,
	BooksIcon,
	CornersInIcon,
	CornersOutIcon,
	KeyboardIcon,
	ListBulletsIcon,
	PauseIcon,
	PlayIcon,
	SlidersHorizontalIcon,
	TextAaIcon,
} from "@phosphor-icons/react";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export type ReadPanelId = "mode" | "chapters" | "keys" | "text" | "contents" | "volumes";

const PANELS: Record<ReadPanelId, Icon> = {
	mode: SlidersHorizontalIcon,
	chapters: ListBulletsIcon,
	keys: KeyboardIcon,
	text: TextAaIcon,
	contents: ListBulletsIcon,
	volumes: BooksIcon,
};

type ReadToolsProps = {
	panel: ReadPanelId | null;
	/** What there is to open, from the top down. */
	panels: ReadonlyArray<ReadPanelId>;
	/** `null`: the button for it is somewhere else. */
	fullscreen: boolean | null;
	/** "Open in YACReader". `null`: it still arrives, and no other program can read it. */
	outside: string | null;
	/** It goes on by itself. */
	running: boolean;
	onRun: () => void;
	onPanel: (id: ReadPanelId) => void;
	onOutside: () => void;
	onFullscreen: () => void;
};

/**
 * The tools at the right side of the reader.
 *
 * @example
 * ```tsx
 * <ReadTools panel={null} panels={["mode", "keys"]} running={false} fullscreen={false} outside="Open in YACReader" onRun={run} onPanel={toggle} onOutside={openOutside} onFullscreen={toggleFull} />
 * ```
 */
export default function ReadTools(props: ReadToolsProps): ReactNode {
	// Props
	const { panel, panels, fullscreen, outside, running, onRun, onPanel, onOutside, onFullscreen } = props;

	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-1 rounded-full border border-white/12 bg-neutral-950 p-1.5 shadow-lg shadow-black/40">
			<RoundButton pressed={running} onClick={onRun} icon={running ? PauseIcon : PlayIcon} label={t(running ? "reader.auto.stop" : "reader.auto.start")} />
			{panels.map((id) => (
				<RoundButton key={id} icon={PANELS[id]} pressed={panel === id} label={t(`reader.panel.${id}`)} onClick={(): void => onPanel(id)} />
			))}
			{outside !== null && <RoundButton icon={ArrowSquareOutIcon} label={outside} onClick={onOutside} />}
			{fullscreen !== null && (
				<RoundButton onClick={onFullscreen} icon={fullscreen ? CornersInIcon : CornersOutIcon} label={t(fullscreen ? "watch.window" : "watch.fullscreen")} />
			)}
		</div>
	);
}
