import { folderOf, type UnsortedGroup } from "../utils/unsorted.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SeriesPicks from "./SeriesPicks.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type UnsortedGroupCardProps = {
	mode: Mode;
	group: UnsortedGroup;
	/** A pick is being saved. */
	busy: boolean;
	onPick: (group: UnsortedGroup, series: SeriesCard) => void;
};

/** File names shown before the rest are counted. */
const MOST_NAMES = 3;

/**
 * Files that call their series the same, what AniList thinks it is, and a search for when none of those is it.
 *
 * @example
 * ```tsx
 * <UnsortedGroupCard mode="anime" group={group} busy={false} onPick={pick} />
 * ```
 */
export default function UnsortedGroupCard({ mode, group, busy, onPick }: UnsortedGroupCardProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, season, files } = group;
	// A name nothing could be read from is the title already.
	const named = files.length === 1 && files[0]?.file.name === title;

	return (
		<li data-unsorted={group.key} className="rounded-[18px] border border-border/70 bg-card/60 p-4">
			<h3 className="text-[15px] font-semibold text-balance">{season !== null && season > 1 ? t("library.unsorted.season", { title, n: season }) : title}</h3>
			{!named && (
				<ul className="m-0 mt-1 list-none p-0 text-[12.5px] text-muted-foreground">
					{files.slice(0, MOST_NAMES).map(({ file }) => (
						<li key={file.id} title={file.path} className="truncate">
							{folderOf(file.path)} / {file.name}
						</li>
					))}
					{files.length > MOST_NAMES && <li>{t("library.unsorted.more", { count: files.length - MOST_NAMES })}</li>}
				</ul>
			)}
			<SeriesPicks mode={mode} title={title} busy={busy} candidates={group.candidates} onPick={(series): void => onPick(group, series)} />
		</li>
	);
}
