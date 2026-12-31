import { itemPath, relative, unitTag } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { Moment } from "./Timeline.tsx";
import type { ReactNode } from "react";

/**
 * A series at its hour of a timeline. The time stands on the line, so this says the unit, and in words how long until the next one.
 *
 * @example
 * ```tsx
 * <SeriesMoment mode="anime" item={item} moment={{ at, out: false, next: true }} />
 * ```
 */
export default function SeriesMoment({ mode, item, moment }: { mode: Mode; item: HomeBlockItem; moment: Moment }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { note } = item;
	const unit = note?.kind === "airs" || note?.kind === "released" ? note.unit : null;
	const facts = [unit !== null && unitTag(unit, mode), note?.kind === "airs" && note.about && t("time.notExact")].filter(Boolean).join(" · ");

	return (
		<Link
			to={itemPath(item)}
			className={cn(FOCUS_RING, "my-1 flex min-w-0 items-center gap-3.5 rounded-2xl px-2 py-1.5 transition-colors hover:bg-foreground/[0.035]")}
		>
			<Cover item={item} className="size-11 shrink-0 rounded-(--pic,12px) ring-1 ring-foreground/10" />
			<span className="min-w-0 flex-1">
				<span className="block truncate text-[14.5px] font-semibold text-foreground">{item.title}</span>
				{facts && <span className="block text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>}
			</span>
			{moment.next && moment.at !== null ? (
				<span className="shrink-0 rounded-full bg-primary/12 px-2.5 py-1 text-[12px] font-semibold text-primary">{relative(moment.at, intl)}</span>
			) : (
				moment.out && note?.kind === "airs" && <span className="shrink-0 text-[12.5px] text-muted-foreground">{t("home.airing.out")}</span>
			)}
		</Link>
	);
}
