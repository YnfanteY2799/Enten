import KeysPanel, { type KeyGroups } from "@/components/pages/Watch/parts/panels/KeysPanel.tsx";
import WatchPanel from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence } from "motion/react";

import ChaptersPanel from "../../parts/panels/ChaptersPanel.tsx";
import ContentsPanel from "./panels/ContentsPanel.tsx";
import TextPanel from "./panels/TextPanel.tsx";

import type { NovelBook, NovelMark, ReaderSession } from "@/api/Reader/index.ts";
import type { NovelPrefs } from "@/stores/settingsStore.ts";
import type { ReadPanelId } from "../../parts/ReadTools.tsx";
import type { BookActions } from "../../utils/useBook.ts";
import type { Sitting } from "../../utils/useSitting.ts";
import type { NovelGoal } from "../utils/places.ts";
import type { ReactNode } from "react";

/** What `useReadKeys` and the pointer do. */
const KEYS: KeyGroups = [
	[
		"reader.novel.keys.text",
		[
			["reader.keys.forward", ["space", "J"]],
			["reader.keys.back", ["shiftSpace", "K"]],
			["reader.novel.keys.sides", ["←", "→"]],
			["reader.keys.nudge", ["↑", "↓"]],
			["reader.novel.keys.ends", ["home", "end"]],
			["reader.novel.keys.section", ["[", "]"]],
			["reader.novel.keys.volume", ["P", "N"]],
			["reader.novel.keys.mark", ["B"]],
		],
	],
	[
		"reader.keys.look",
		[
			["reader.novel.keys.size", ["−", "+"]],
			["reader.novel.keys.flow", ["W"]],
			["reader.keys.auto", ["A"]],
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

type NovelPanelsProps = {
	panel: ReadPanelId | null;
	session: ReaderSession;
	text: NovelBook;
	sitting: Sitting;
	actions: BookActions;
	/** The chapter that is read, in the contents. */
	now: number;
	/** `null`: they are not here yet. */
	marks: ReadonlyArray<NovelMark> | null;
	onUnmark: (mark: NovelMark) => void;
	onGoTo: (goal: NovelGoal) => void;
	onNovel: (change: Partial<NovelPrefs>) => void;
	onClose: () => void;
};

/**
 * The panel that is open beside the text: how it looks, the contents, the volumes, or the keys. None while Enten is locked.
 *
 * @example
 * ```tsx
 * <NovelPanels panel={panel} session={session} text={text} sitting={sitting} actions={actions} now={chapter} marks={marks} onUnmark={remove} onGoTo={goTo} onNovel={change} onClose={close} />
 * ```
 */
export default function NovelPanels(props: NovelPanelsProps): ReactNode {
	// Props
	const { panel, session, text, sitting, actions, now, marks, onUnmark, onGoTo, onNovel, onClose } = props;

	// Hooks
	const t = useT();
	const locked = useSessionStore((state) => state.locked);
	const { value: prefs, patch } = useSettingsSlice("reader");

	// Constants
	const { series, detail, openCopy, openUnit } = actions;

	return (
		<AnimatePresence mode="wait">
			{panel && !locked && (
				<WatchPanel
					key={panel}
					onClose={onClose}
					title={t(`reader.panel.${panel}`)}
					className="top-20 right-20 bottom-22 w-[340px] bg-neutral-950 max-sm:right-4"
				>
					{panel === "text" && <TextPanel look={sitting.look} prefs={prefs} novel={prefs.novel} onLook={sitting.setLook} onNovel={onNovel} onPrefs={patch} />}
					{panel === "contents" && <ContentsPanel book={text} now={now} marks={marks} onOpen={onGoTo} onUnmark={onUnmark} />}
					{panel === "volumes" && series && detail && (
						<ChaptersPanel
							detail={detail}
							session={session}
							seriesId={series.id}
							onCopy={(copy): void => {
								onClose();
								openCopy(copy);
							}}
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
