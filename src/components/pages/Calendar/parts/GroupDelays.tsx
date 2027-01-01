import { ClockCountdownIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { delayText } from "../utils/delays.ts";
import CalendarPanel from "./CalendarPanel.tsx";

import type { GroupDelay } from "@/api/Rules/index.ts";
import type { ReactNode } from "react";

/** The fastest ones. The card stays the same size whatever is followed. */
const SHOWN = 8;
/** So many episodes count for a group, and each has a bar. The newest is the last one. */
const FROM_END = [8, 7, 6, 5, 4, 3, 2, 1];

/**
 * How long each group takes from the broadcast to the file: the usual time, and a bar for each of its last episodes.
 *
 * Trap: the bars of a group are measured against its own slowest episode, so they say how steady it is. Against the others, one group that
 * takes days would leave the rest flat.
 *
 * @example
 * ```tsx
 * <GroupDelays delays={delays} />
 * ```
 */
export default function GroupDelays({ delays }: { delays: ReadonlyArray<GroupDelay> | undefined }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const shown = (delays ?? []).slice(0, SHOWN);

	return (
		<CalendarPanel id="calendar-delays" icon={ClockCountdownIcon} title={t("calendar.delays")}>
			<p className="mt-2 text-[13px] leading-snug text-pretty text-muted-foreground">
				{t(delays?.length === 0 ? "calendar.delays.none" : "calendar.delays.about")}
			</p>
			<ul className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0 empty:hidden">
				{shown.map(({ name, medianMin, last }) => (
					<li key={name} className="flex items-center gap-3 text-[13.5px]">
						<span title={name} className="w-26 shrink-0 truncate font-medium">
							{name}
						</span>
						<span aria-hidden className="flex h-6 max-w-40 min-w-0 flex-1 items-end gap-1">
							{FROM_END.map((place) => {
								const took = last[last.length - place];
								return (
									<span
										key={place}
										style={{ height: took === undefined ? undefined : `${String(Math.max(8, (took / Math.max(1, ...last)) * 100))}%` }}
										className={took === undefined ? "h-px flex-1 bg-foreground/15" : "flex-1 rounded-[3px] bg-primary/70"}
									/>
								);
							})}
						</span>
						<span className="ml-auto w-16 shrink-0 text-right text-muted-foreground tabular-nums">{delayText(medianMin, intl)}</span>
					</li>
				))}
			</ul>
		</CalendarPanel>
	);
}
