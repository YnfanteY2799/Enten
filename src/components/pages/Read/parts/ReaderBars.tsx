import ReadTools, { type ReadPanelId } from "./ReadTools.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { bookLabel } from "../utils/words.ts";
import ComingChip from "./ComingChip.tsx";
import ReadBottom from "./ReadBottom.tsx";
import ReadSides from "./ReadSides.tsx";
import ReadBars from "./ReadBars.tsx";
import ReadTop from "./ReadTop.tsx";
import type useReaderRun from "../utils/useReaderRun.ts";

import type { ReaderLook } from "@/api/Reader/index.ts";
import type { BookActions } from "../utils/useBook.ts";
import type { Sitting } from "../utils/useSitting.ts";
import type { BookPages } from "../utils/usePages.ts";
import type { ReactNode } from "react";

type ReaderBarsProps = {
	sitting: Sitting;
	actions: BookActions;
	book: BookPages;
	shown: boolean;
	/** The end card shows. */
	ended: boolean;
	auto: ReturnType<typeof useReaderRun>["auto"];
	minutes: ReturnType<typeof useReaderRun>["minutes"];
	panel: ReadPanelId | null;
	/** Opens a panel, or closes the one that is open. */
	onPanel: (id: ReadPanelId) => void;
	fullscreen: boolean;
	onFullscreen: () => void;
	onSide: (which: "left" | "right") => void;
	onSeek: (page: number) => void;
	onLook: (change: Partial<ReaderLook>) => void;
	onWider: (yes: boolean) => void;
};

/**
 * What lies over the pages of a chapter: the title and the mode above, the tools at the side, the place below. Until it is open there is only the top.
 *
 * @example
 * ```tsx
 * <ReaderBars sitting={sitting} actions={actions} book={book} shown={visible} ended={ended} auto={auto} minutes={minutes} panel={panel} … />
 * ```
 */
export default function ReaderBars(props: ReaderBarsProps): ReactNode {
	// Props
	const { sitting, actions, book, shown, ended, auto, minutes, panel, onPanel, fullscreen, onFullscreen, onSide, onSeek, onLook, onWider } = props;

	// Hooks
	const t = useT();
	const { value: prefs, patch } = useSettingsSlice("reader");
	const { session, waits, arriving, problem } = sitting;
	const { series, title, fileId, outside, favorite, back, openOutside, setFavorite } = actions;
	const { count, mode, direction, index, shown: pages } = book;

	// Constants
	const paged = mode === "paged";
	const rtl = paged && direction === "rtl";
	const subtitle = [session?.unit && bookLabel(session.unit, t), count > 0 && t("reader.pages", { count })].filter(Boolean).join(" · ");

	return (
		<ReadBars shown={shown}>
			<div className="absolute inset-x-0 top-0 *:pointer-events-auto">
				<ReadTop
					mode={mode}
					onBack={back}
					title={title}
					onWider={onWider}
					subtitle={subtitle}
					bare={problem !== null || waits !== null}
					chip={arriving && <ComingChip arriving={arriving} />}
					spreads={prefs.spreads}
					stripWidth={prefs.stripWidth}
					onMode={(next): void => onLook({ mode: next })}
					onSpreads={(next): void => patch({ spreads: next })}
					favorite={favorite}
					onFavorite={setFavorite}
				/>
			</div>
			{session && !problem && (
				<>
					{paged && <ReadSides rtl={rtl} first={index === 0 && !ended} onSide={onSide} className="bg-black/60 hover:bg-black/80" />}
					<div className="pointer-events-auto absolute top-1/2 right-3 -translate-y-1/2">
						<ReadTools
							panel={panel}
							onRun={auto.toggle}
							running={auto.running}
							outside={fileId === null ? null : outside}
							fullscreen={fullscreen}
							onOutside={openOutside}
							panels={series ? ["mode", "chapters", "keys"] : ["mode", "keys"]}
							onFullscreen={onFullscreen}
							onPanel={onPanel}
						/>
					</div>
					<div className="pointer-events-auto absolute inset-x-0 bottom-0">
						<ReadBottom rtl={rtl} shown={pages} count={count} onSeek={onSeek} webtoon={!paged} minutes={minutes} address={arriving ? null : session.address} />
					</div>
				</>
			)}
		</ReadBars>
	);
}
