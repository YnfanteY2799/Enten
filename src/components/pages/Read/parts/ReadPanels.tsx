import KeysPanel, { type KeyGroups } from "@/components/pages/Watch/parts/panels/KeysPanel.tsx";
import WatchPanel from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence } from "motion/react";

import ChaptersPanel from "./panels/ChaptersPanel.tsx";
import ModePanel from "./panels/ModePanel.tsx";

import type { ReaderLook } from "@/api/Reader/index.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { BookPages } from "../utils/usePages.ts";
import type { Sitting } from "../utils/useSitting.ts";
import type { ReadPanelId } from "./ReadTools.tsx";
import type { ReactNode } from "react";

/** What `useReadKeys` and the pointer do. */
const KEYS: KeyGroups = [
	[
		"reader.keys.pages",
		[
			["reader.keys.sides", ["←", "→"]],
			["reader.keys.forward", ["space", "J"]],
			["reader.keys.back", ["shiftSpace", "K"]],
			["reader.keys.nudge", ["↑", "↓"]],
			["reader.keys.ends", ["home", "end"]],
			["reader.keys.chapters", ["P", "N"]],
		],
	],
	[
		"reader.keys.look",
		[
			["reader.keys.auto", ["A"]],
			["reader.keys.mode", ["W"]],
			["reader.keys.spreads", ["D"]],
			["reader.keys.zoom", ["ctrlWheel"]],
			["reader.keys.closer", ["doubleClick"]],
		],
	],
	[
		"watch.keys.window",
		[
			["watch.keys.fullscreen", ["F"]],
			["watch.keys.escape", ["Esc"]],
		],
	],
];

type ReadPanelsProps = {
	panel: ReadPanelId | null;
	sitting: Sitting;
	actions: BookActions;
	book: BookPages;
	onLook: (change: Partial<ReaderLook>) => void;
	onClose: () => void;
};

/**
 * The panel that is open beside the pages: how they are shown, the chapters, or the keys. None while Enten is locked.
 *
 * @example
 * ```tsx
 * <ReadPanels panel={panel} sitting={sitting} actions={actions} book={book} onLook={changeLook} onClose={close} />
 * ```
 */
export default function ReadPanels({ panel, sitting, actions, book, onLook, onClose }: ReadPanelsProps): ReactNode {
	// Hooks
	const t = useT();
	const locked = useSessionStore((state) => state.locked);
	const { value: prefs, patch } = useSettingsSlice("reader");

	// Constants
	const { session, look } = sitting;
	const { series, detail, openCopy, openUnit } = actions;

	return (
		<AnimatePresence mode="wait">
			{session && panel && !locked && (
				<WatchPanel key={panel} onClose={onClose} title={t(`reader.panel.${panel}`)} className="top-20 right-20 bottom-22 w-[330px] bg-neutral-950 max-sm:right-4">
					{panel === "mode" && (
						<ModePanel mode={book.mode} look={look} prefs={prefs} onLook={onLook} onPrefs={patch} direction={book.direction} found={session.found} />
					)}
					{panel === "chapters" && series && detail && (
						<ChaptersPanel
							detail={detail}
							session={session}
							onCopy={(copy): void => {
								onClose();
								openCopy(copy);
							}}
							seriesId={series.id}
							onOpen={(id, unit): void => {
								onClose();
								openUnit(id, unit);
							}}
						/>
					)}
					{panel === "keys" && <KeysPanel groups={KEYS} />}
				</WatchPanel>
			)}
		</AnimatePresence>
	);
}
