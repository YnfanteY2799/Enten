import { isLate, leftText } from "@/components/pages/Following/utils/agenda.ts";
import StateMark from "@/components/pages/Following/parts/StateMark.tsx";
import { BroadcastIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type EntryStateProps = {
	mode: Mode;
	now: number;
	item: CalendarItem;
	/** A source has had it. */
	found: boolean;
	/** Only the sign, where there is no room for the word. */
	bare?: boolean;
};

/**
 * How long until an entry comes, or how far along it is once it is out: here, on its way, on a source, or waited for.
 *
 * @example
 * ```tsx
 * <EntryState mode="anime" now={now} item={item} found={wasFound(item, found)} />
 * ```
 */
export default function EntryState({ mode, now, item: { next, state }, found, bare = false }: EntryStateProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const isHere = state === "ready" || state === "downloading";

	if (!isHere && found) {
		return (
			<span data-found title={t("calendar.found.hint")} className="inline-flex min-w-0 items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
				<BroadcastIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
				<span className={bare ? "sr-only" : "truncate"}>{t("calendar.found")}</span>
			</span>
		);
	}
	if (!isHere && isLate(next, now)) return <span className="truncate">{t("time.anyTime")}</span>;
	if (!isHere && next.at > now) return <span className="truncate font-medium text-primary">{t("following.in", { left: leftText(next, words, now) })}</span>;
	return <StateMark mode={mode} state={state} className={bare ? "[&>span]:sr-only" : undefined} />;
}
