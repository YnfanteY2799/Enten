import { formatAge, formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import { QualityChoice, type ReleaseGet } from "./ReleaseActions.tsx";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { itemPath, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useOnDisk from "../utils/useOnDisk.ts";
import CompactLine from "./CompactLine.tsx";
import { Link } from "react-router";
import ReleaseButtons from "./ReleaseButtons.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ReleaseLineProps = {
	mode: Mode;
	item: HomeBlockItem;
	/** For a release a source lists. */
	get?: ReleaseGet;
	/** Another quality of the same release was picked, by the title of its release. */
	onVersion?: (title: string) => void;
};

/** Something found in it, its quality or a choice of it, its size and how old it is. */
function LineFacts({ item, age, onVersion }: Pick<ReleaseLineProps, "item" | "onVersion"> & { age: string | null }): ReactNode {
	// Constants
	const { release, parsed, torrentId, safetyBadge: badge, versions = [] } = item;
	const [quality] = qualityTags(parsed);
	const size = release ? release.sizeBytes : item.sizeBytes;
	const many = versions.length > 1 && onVersion !== undefined;
	const found = torrentId !== undefined && (badge === "skipped" || badge === "blocked");

	return (
		<>
			{found && <SafetyBadgeChip badge={badge} />}
			{many ? <QualityChoice small item={item} onPick={onVersion} /> : quality && !found && <span className="@max-md:hidden">{quality}</span>}
			{size ? <span className="min-w-15 text-right @max-md:hidden">{formatSizeBytes(size)}</span> : null}
			{age && !many && <span className={cn("text-right @max-lg:hidden", release ? "min-w-7" : "min-w-22")}>{age}</span>}
		</>
	);
}

/**
 * A release as one line of the compact layout: what `ReleaseCard` says, without its picture and its group.
 *
 * Trap: there is no room for *not checked yet*, so a line says nothing about safety unless something was found or it is on disk. Never show
 * *Checked* for a listed release.
 *
 * @example
 * ```tsx
 * <ReleaseLine mode="anime" item={item} get={{ phase: "idle", error: null, note: null, onGet: get }} />
 * ```
 */
export default function ReleaseLine({ mode, item, get, onVersion }: ReleaseLineProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;
	const onDisk = useOnDisk(item.release);

	// Constants
	const { release, parsed } = item;
	const unit = formatUnitTag(parsed, mode, t);
	const age = release ? formatAge(release.publishedUnix, Math.floor(Date.now() / 1000)) : noteText(item.note, mode, words);
	const failed = !onDisk && get?.phase === "error" ? get.error : null;

	return (
		<CompactLine
			title={
				<>
					{release ? (
						<span title={release.title} className="truncate">
							{item.title}
						</span>
					) : (
						<Link to={itemPath(item)} className={cn(FOCUS_RING, "truncate rounded-sm after:absolute after:inset-0")}>
							{item.title}
						</Link>
					)}
					{unit && <span className="shrink-0 text-[12px] font-semibold text-primary tabular-nums">{unit}</span>}
				</>
			}
		>
			{failed ? (
				<span role="status" title={failed} className="max-w-48 truncate text-destructive">
					{failed}
				</span>
			) : (
				<LineFacts item={item} age={age} onVersion={onVersion} />
			)}
			{release?.remake && <span className="font-medium text-amber-800 dark:text-amber-300">{t("search.row.remake")}</span>}
			<span className={cn("flex justify-end", release && "min-w-21")}>
				<ReleaseButtons small item={item} get={get} onDisk={onDisk} />
			</span>
		</CompactLine>
	);
}
