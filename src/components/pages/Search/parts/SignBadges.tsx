import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReleaseSigns } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SignBadgesProps = {
	mode: Mode;
	signs: ReleaseSigns | null;
	/** Its series is in the library. Said only when nothing closer is known. */
	inLibrary: boolean;
};

const BADGE = "rounded-md px-1.5 font-medium";
const MINE = "bg-sky-500/12 text-sky-700 dark:text-sky-300";

/**
 * What a release is to the user (F189): a rule asks for it, it is on the disk, it was watched, or it is from a disc and the file here is not.
 *
 * @example
 * ```tsx
 * <SignBadges mode="anime" signs={signsByKey[key] ?? null} inLibrary={false} />
 * ```
 */
export default function SignBadges({ mode, signs, inLibrary }: SignBadgesProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const better = signs?.betterThan ?? null;
	const isHere = signs?.onDisk === true;
	const isWatched = signs?.watched === true;

	return (
		<>
			{signs?.rule && <span className={cn(BADGE, "bg-primary/10 text-primary")}>{t("search.row.rule")}</span>}
			{/* The disc says that there is a file already. */}
			{better !== null && (
				<span className={cn(BADGE, "bg-violet-500/12 text-violet-800 dark:text-violet-300")}>{t("search.row.better", { have: better })}</span>
			)}
			{isHere && better === null && <span className={cn(BADGE, MINE)}>{t("search.row.onDisk")}</span>}
			{isWatched && (
				<span className={cn(BADGE, "bg-foreground/[0.06] text-foreground/80")}>{t(mode === "anime" ? "search.row.watched" : "search.row.read")}</span>
			)}
			{inLibrary && !isHere && !isWatched && <span className={cn(BADGE, MINE)}>{t("search.row.inLibrary")}</span>}
		</>
	);
}
