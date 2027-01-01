import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { PatchParams } from "@/utils/hooks/useUrlParams.ts";
import type { CalendarShown } from "../utils/shown.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

type CalendarEmptyProps = {
	mode: Mode;
	shown: CalendarShown;
	/** There is something, and the filters leave it out. */
	isFiltered: boolean;
	/** *All* can be chosen. */
	hasAll: boolean;
	patch: PatchParams;
};

/** The way on: take the filters off, look at every series, or search for one. */
function EmptyAction({ shown, isFiltered, hasAll, patch }: Omit<CalendarEmptyProps, "mode">): ReactNode {
	// Hooks
	const t = useT();

	if (isFiltered) {
		return (
			<button type="button" onClick={(): void => patch({ format: null, has: null })} className={ACTION}>
				{t("calendar.empty.clear")}
			</button>
		);
	}
	return hasAll && shown.list !== "all" ? (
		<button type="button" onClick={(): void => patch({ list: "all" })} className={ACTION}>
			{t("calendar.empty.all")}
		</button>
	) : (
		<Link to="/Search" className={ACTION}>
			{t("calendar.empty.search")}
		</Link>
	);
}

/**
 * Nothing on these days: because there is nothing, or because of the filters.
 *
 * @example
 * ```tsx
 * <CalendarEmpty mode="anime" shown={shown} isFiltered={false} hasAll patch={patchParams} />
 * ```
 */
export default function CalendarEmpty({ mode, shown, isFiltered, hasAll, patch }: CalendarEmptyProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { view, list, onSources } = shown;
	const filteredHint = onSources ? t("calendar.sources.hint") : undefined;

	return (
		<KaomojiEmpty
			kind="calendar"
			mascot="tearing"
			key={`${mode} ${view} ${list} ${String(isFiltered)}`}
			line={isFiltered ? t("calendar.empty.filtered") : t("calendar.empty", { mode, view, list })}
			hint={isFiltered ? filteredHint : t("calendar.empty.hint", { mode, list })}
			action={<EmptyAction shown={shown} isFiltered={isFiltered} hasAll={hasAll} patch={patch} />}
		/>
	);
}
