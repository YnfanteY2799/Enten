import WidgetCard, { WidgetNothing } from "./WidgetCard.tsx";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { itemKey, itemPath, unitTag } from "../utils/words.ts";
import { homeBlockDataOptions } from "@/api/Home/index.ts";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { EMPTY_ACTION } from "../utils/looks.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/** Looks up the one that is missing, as release groups number it. Several are found under the name alone. */
function findPath(item: HomeBlockItem, units: ReadonlyArray<number>, count: number): string {
	const [unit] = units;
	if (count !== 1 || unit === undefined) return itemPath(item);
	return `/Search?q=${encodeURIComponent(`${item.romaji ?? item.title} ${String(unit).padStart(2, "0")}`)}`;
}

/**
 * What is out for the series you are in the middle of and is not on this computer, by number, each with *Find*. Holes before the last one you
 * saw do not count, and neither does what is downloading (`missing.rs`).
 *
 * @example
 * ```tsx
 * <WidgetMissing block={block} />
 * ```
 */
export default function WidgetMissing({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { id, mode } = block;

	// Hooks
	const { t, intl } = useIntl();
	const client = useQueryClient();
	const options = homeBlockDataOptions(mode, id);
	const { data } = useQuery({ ...options, enabled: isTauriRuntime() });
	const again = (): void => void client.invalidateQueries({ queryKey: options.queryKey });
	useTauriEvent("enten:library-changed", again);
	useTauriEvent("enten:torrent-event", again);

	// Constants
	const items = data?.items ?? [];
	const more = (data?.total ?? 0) - items.length;

	if (items.length === 0) return <WidgetCard block={block}>{data && <WidgetNothing>{t("home.widget.missing.none", { mode })}</WidgetNothing>}</WidgetCard>;

	return (
		<WidgetCard block={block}>
			<ul className="m-0 grid list-none content-start gap-x-6 gap-y-3 p-0 @2xl:grid-cols-2">
				{items.map((item) => {
					const { note } = item;
					if (note?.kind !== "missing") return null;
					const { count, units } = note;
					const rest = count - units.length;
					return (
						<li key={itemKey(item)} className="flex min-w-0 items-center gap-3">
							<Cover item={item} className="aspect-2/3 w-8.5 shrink-0 rounded-(--pic,7px) ring-1 ring-foreground/10" />
							<span className="min-w-0 flex-1">
								<span title={item.title} className="block truncate text-[13.5px] font-semibold text-foreground">
									{item.title}
								</span>
								<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">
									{units.map((unit) => unitTag(unit, mode)).join(", ")}
									{rest > 0 && ` ${t("home.widget.missing.more", { count: rest })}`}
								</span>
							</span>
							<Link
								to={findPath(item, units, count)}
								aria-label={t("home.widget.missing.find", { title: item.title })}
								className={cn(EMPTY_ACTION, "h-8 gap-1.5 px-3 text-[12.5px]")}
							>
								<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
								{t("home.widget.missing.go")}
							</Link>
						</li>
					);
				})}
			</ul>
			{more > 0 && (
				<p className="mt-auto pt-3 text-[12.5px] text-muted-foreground">{t("home.widget.missing.others", { count: more, number: intl.formatNumber(more) })}</p>
			)}
		</WidgetCard>
	);
}
