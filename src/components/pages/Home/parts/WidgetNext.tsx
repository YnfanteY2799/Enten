import { homeBlockDataOptions, type HomeBlock, type HomeBlockItem } from "@/api/Home/index.ts";
import { itemKey, itemPath, soon, unitTag } from "../utils/words.ts";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import WidgetCard, { WidgetNothing } from "./WidgetCard.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import useNow from "../utils/useNow.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { IntlState } from "@/utils/i18n/types.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const parts = [
	{ size: DAY, unit: "day" },
	{ size: HOUR, unit: "hour" },
	{ size: MINUTE, unit: "minute" },
] as const;

type Upcoming = { item: HomeBlockItem; at: number; unit: number | null; about: boolean };

/** The two largest parts of what is left: days and hours, hours and minutes, or minutes. */
function countdown(left: number, intl: IntlState["intl"]): Array<{ value: string; unit: string }> {
	const first = Math.max(
		0,
		parts.findIndex(({ size }) => left >= size),
	);
	const from = left < MINUTE ? 2 : first;
	return parts.slice(from, from + 2).map(({ size, unit }, index) => {
		const above = parts[from + index - 1]?.size;
		const count = Math.floor((index > 0 && above ? left % above : left) / size);
		const written = intl.formatNumberToParts(Math.max(unit === "minute" && index === 0 ? 1 : 0, count), { style: "unit", unit, unitDisplay: "short" });
		const pick = (wanted: boolean): string =>
			written
				.filter((part) => (part.type === "unit") === wanted)
				.map((part) => part.value)
				.join("")
				.trim();
		return { value: pick(false), unit: pick(true) };
	});
}

/**
 * How long until the next episode or chapter of a series you have or follow, over its picture, and the two after it.
 *
 * @example
 * ```tsx
 * <WidgetNext block={block} />
 * ```
 */
export default function WidgetNext({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { id, mode } = block;

	// Hooks
	const { t, intl } = useIntl();
	const now = useNow(MINUTE);
	const { data, refetch } = useQuery({ ...homeBlockDataOptions(mode, id), enabled: isTauriRuntime() });

	// Constants
	const dated = (data?.items ?? []).flatMap(
		(item): Array<Upcoming> => (item.note?.kind === "airs" ? [{ item, at: item.note.at, unit: item.note.unit, about: item.note.about }] : []),
	);
	const [first, ...then] = dated.filter(({ at }) => at > now);
	const passed = dated.some(({ at }) => at <= now);

	// Effects
	useEffect(() => {
		// One came out while Home was open: ask for the ones after it.
		if (passed) void refetch();
	}, [passed, refetch]);

	return !first ? (
		<WidgetCard block={block}>{data && <WidgetNothing>{t("home.widget.next.none", { mode })}</WidgetNothing>}</WidgetCard>
	) : (
		<WidgetCard
			block={block}
			backdrop={
				<>
					<Cover wide item={first.item} className="absolute inset-0 -z-20" />
					{/* The words follow the theme, so the picture is only let through where there are none. */}
					<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-card via-card/88 to-card/55" />
				</>
			}
			className="justify-end gap-4"
		>
			<div className="mt-auto min-w-0">
				<p role="timer" className="flex flex-wrap items-baseline gap-x-3 font-heading font-bold tabular-nums">
					{countdown(first.at - now, intl).map(({ value, unit }) => (
						<span key={unit} className="text-[clamp(2.25rem,14cqw,3.5rem)] leading-none">
							{value}
							<span className="ml-1 text-[15px] font-semibold text-foreground/75">{unit}</span>
						</span>
					))}
				</p>
				<Link
					to={itemPath(first.item)}
					title={first.item.title}
					className={cn(FOCUS_RING, "mt-2.5 block truncate rounded-sm font-heading text-[16px] font-bold underline-offset-4 hover:underline")}
				>
					{first.item.title}
				</Link>
				<p className="text-[13px] text-foreground/75 tabular-nums">
					{[first.unit === null ? null : unitTag(first.unit, mode), soon(first, { t, intl }, now)].filter(Boolean).join(" · ")}
				</p>
			</div>
			{then.length > 0 && (
				<ul className="m-0 flex list-none flex-col gap-1 border-t border-foreground/12 p-0 pt-3 text-[13px]">
					{then.map(({ item, at, unit, about }) => (
						<li key={itemKey(item)} className="flex min-w-0 items-baseline gap-3">
							<Link
								to={itemPath(item)}
								title={item.title}
								className={cn(FOCUS_RING, "min-w-0 flex-1 truncate rounded-sm font-medium underline-offset-4 hover:underline")}
							>
								{item.title}
							</Link>
							<span className="shrink-0 text-foreground/75 tabular-nums">
								{[unit === null ? null : unitTag(unit, mode), soon({ at, about }, { t, intl }, now)].filter(Boolean).join(" · ")}
							</span>
						</li>
					))}
				</ul>
			)}
		</WidgetCard>
	);
}
