import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ArrowSquareOutIcon, CornersInIcon, CornersOutIcon, KeyboardIcon, ListBulletsIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export type ReadPanelId = "mode" | "chapters" | "keys";

const PANELS: ReadonlyArray<[ReadPanelId, Icon]> = [
	["mode", SlidersHorizontalIcon],
	["chapters", ListBulletsIcon],
	["keys", KeyboardIcon],
];

type ReadToolsProps = {
	panel: ReadPanelId | null;
	/** Without a series there are no chapters. */
	chapters: boolean;
	fullscreen: boolean;
	/** "Open in YACReader". */
	outside: string;
	onPanel: (id: ReadPanelId) => void;
	onOutside: () => void;
	onFullscreen: () => void;
};

/**
 * The tools at the right side of the reader.
 *
 * @example
 * ```tsx
 * <ReadTools panel={null} chapters fullscreen={false} outside="Open in YACReader" onPanel={toggle} onOutside={openOutside} onFullscreen={toggleFull} />
 * ```
 */
export default function ReadTools({ panel, chapters, fullscreen, outside, onPanel, onOutside, onFullscreen }: ReadToolsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-1 rounded-full border border-white/12 bg-neutral-950 p-1.5 shadow-lg shadow-black/40">
			{PANELS.filter(([id]) => chapters || id !== "chapters").map(([id, icon]) => (
				<RoundButton key={id} icon={icon} pressed={panel === id} label={t(`reader.panel.${id}`)} onClick={(): void => onPanel(id)} />
			))}
			<RoundButton icon={ArrowSquareOutIcon} label={outside} onClick={onOutside} />
			<RoundButton onClick={onFullscreen} icon={fullscreen ? CornersInIcon : CornersOutIcon} label={t(fullscreen ? "watch.window" : "watch.fullscreen")} />
		</div>
	);
}
