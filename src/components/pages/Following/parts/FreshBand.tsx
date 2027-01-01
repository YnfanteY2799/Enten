import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { unitTag } from "@/components/pages/Home/utils/words.ts";
import { CheckIcon, SparkleIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { RadarOut } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** More than this are counted. */
const NAMED = 6;

/**
 * *New since your last visit*: what came out, until the user says they saw it.
 *
 * @example
 * ```tsx
 * <FreshBand mode="anime" fresh={overview.fresh} onSeen={markSeen} />
 * ```
 */
export default function FreshBand({ mode, fresh, onSeen }: { mode: Mode; fresh: ReadonlyArray<RadarOut>; onSeen: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<section
			data-fresh
			aria-label={t("following.fresh", { count: fresh.length })}
			className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[24px] border border-primary/40 bg-primary/8 px-5 py-3.5 max-md:px-4"
		>
			<p className="flex shrink-0 items-center gap-2 text-[14.5px] font-semibold">
				<SparkleIcon aria-hidden weight="fill" className="size-4.5 text-primary" />
				{t("following.fresh", { count: fresh.length })}
			</p>
			<ul className="m-0 flex min-w-0 flex-1 basis-56 list-none flex-wrap items-center gap-2 p-0">
				{fresh.slice(0, NAMED).map(({ decision: { id, unit, seriesId }, series }) =>
					series && unit && seriesId !== null ? (
						<li key={id} className="min-w-0">
							<Link
								to={seriesPath(seriesId, unit.number)}
								className={cn(
									FOCUS_RING,
									"flex h-9 max-w-72 items-center gap-2 rounded-full border border-border/70 bg-card/90 pr-3.5 pl-1 text-[13px] font-medium transition-colors hover:border-foreground/30",
								)}
							>
								<ShelfPicture item={series} className="size-7 shrink-0 rounded-full" />
								<span className="truncate">{series.title}</span>
								<span className="shrink-0 text-foreground/75 tabular-nums">{unitTag(unit.number, mode, unit.kind === "volume" ? "volume" : undefined)}</span>
							</Link>
						</li>
					) : null,
				)}
				{fresh.length > NAMED && <li className="text-[13px] text-muted-foreground">{t("following.fresh.more", { count: fresh.length - NAMED })}</li>}
			</ul>
			<Button type="button" variant="ghost" data-mark-seen onClick={onSeen} className="ml-auto h-9 shrink-0 rounded-full px-4 text-[13.5px]">
				<CheckIcon aria-hidden weight="bold" className="size-4" />
				{t("following.seen")}
			</Button>
		</section>
	);
}
