import { useSettingsSlice, type NovelPrefs } from "@/stores/settingsStore.ts";
import ReadTools, { type ReadPanelId } from "../../parts/ReadTools.tsx";
import { goalAt, type startsOf, type NovelGoal } from "../utils/places.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ReadSides from "../../parts/ReadSides.tsx";
import { bookLabel } from "../../utils/words.ts";
import ReadBars from "../../parts/ReadBars.tsx";
import NovelBottom from "./NovelBottom.tsx";
import NovelTop from "./NovelTop.tsx";
import type useNovelRun from "../utils/useNovelRun.ts";

import type { NovelBook, ReaderSession } from "@/api/Reader/index.ts";
import type { BookActions } from "../../utils/useBook.ts";
import type { ReactNode } from "react";

type NovelBarsProps = {
	session: ReaderSession;
	text: NovelBook;
	actions: BookActions;
	shown: boolean;
	/** Where one is, in letters, and in which chapter. */
	at: number;
	chapter: number;
	starts: ReturnType<typeof startsOf>;
	/** The end of the text was on the screen. */
	seen: boolean;
	/** A bookmark is on the screen. `null`: they are not here yet. */
	marked: boolean | null;
	onMark: () => void;
	auto: ReturnType<typeof useNovelRun>["auto"];
	minutes: ReturnType<typeof useNovelRun>["minutes"];
	panel: ReadPanelId | null;
	/** Opens a panel, or closes the one that is open. */
	onPanel: (id: ReadPanelId) => void;
	fullscreen: boolean;
	onFullscreen: () => void;
	onTurn: (forward: boolean) => void;
	onGoTo: (goal: NovelGoal) => void;
	onPrefs: (next: Partial<NovelPrefs>) => void;
};

/**
 * What lies over the text of a novel: the title and its look above, the tools at the side, the place below.
 *
 * @example
 * ```tsx
 * <NovelBars session={session} text={text} actions={actions} shown={visible} at={at} chapter={chapter} starts={starts} seen={false} marked={null} … />
 * ```
 */
export default function NovelBars(props: NovelBarsProps): ReactNode {
	// Props
	const { session, text, actions, shown, at, chapter, starts, seen, marked, onMark, auto, minutes } = props;
	const { panel, onPanel, fullscreen, onFullscreen, onTurn, onGoTo, onPrefs } = props;

	// Hooks
	const t = useT();
	const { novel } = useSettingsSlice("reader").value;
	const { series, title, outside, favorite, back, openOutside, setFavorite } = actions;

	// Constants
	const subtitle = [session.unit && bookLabel(session.unit, t), text.contents[chapter]?.title].filter(Boolean).join(" · ");

	return (
		<ReadBars shown={shown}>
			<div className="absolute inset-x-0 top-0 *:pointer-events-auto">
				<NovelTop
					title={title}
					prefs={novel}
					onMark={onMark}
					onBack={back}
					onPrefs={onPrefs}
					subtitle={subtitle}
					favorite={favorite}
					fullscreen={fullscreen}
					onFavorite={setFavorite}
					marked={marked}
					onFullscreen={onFullscreen}
				/>
			</div>
			{novel.flow === "pages" && <ReadSides onSide={(side): void => onTurn(side === "right")} className="border border-white/12 bg-neutral-950" />}
			<div className="pointer-events-auto absolute top-1/2 right-3 -translate-y-1/2">
				<ReadTools
					panel={panel}
					outside={outside}
					fullscreen={null}
					onRun={auto.toggle}
					running={auto.running}
					onOutside={openOutside}
					onFullscreen={(): void => undefined}
					panels={series ? ["contents", "volumes", "text", "keys"] : ["contents", "text", "keys"]}
					onPanel={onPanel}
				/>
			</div>
			<div className="pointer-events-auto absolute inset-x-0 bottom-0">
				<NovelBottom at={at} book={text} seen={seen} minutes={minutes} onSeek={(letters): void => onGoTo(goalAt(starts, letters))} />
			</div>
		</ReadBars>
	);
}
