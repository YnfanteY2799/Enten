import { ArrowClockwiseIcon, ArrowRightIcon } from "@phosphor-icons/react";
import CardAction from "@/components/pages/Search/parts/CardAction.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { relative } from "../utils/words.ts";
import { Link } from "react-router";
import type useSectionItems from "../utils/useSectionItems.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type SectionBesideProps = Pick<ReturnType<typeof useSectionItems>, "data" | "items" | "reason" | "isAsking" | "retry"> & { block: HomeBlock };

/** The page that holds the rest of a section, where there is one. */
function moreLink({ type, config }: HomeBlock): { to: string; key: string } | null {
	if (type === "source_latest" && config.sourceId) return { to: `/Search?src=${encodeURIComponent(config.sourceId)}`, key: "home.more.search" };
	if (type === "recently_downloaded") return { to: "/Downloads?tab=completed", key: "home.more.downloads" };
	if (type === "play_queue") return { to: "/Library?queue=1", key: "home.more.queue" };
	return null;
}

/**
 * Beside the title of a section: when its source was asked, *ask again*, and the way to the page with the rest.
 *
 * @example
 * ```tsx
 * <SectionBeside block={block} data={data} items={items} reason={reason} isAsking={false} retry={retry} />
 * ```
 */
export default function SectionBeside({ block, data, items, reason, isAsking, retry }: SectionBesideProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const more = items.length === 0 ? null : moreLink(block);
	const source = block.type === "source_latest" && data !== undefined && reason !== "no_source" && reason !== "source_off";

	return (
		<div className="flex items-center gap-3 text-[12.5px] text-muted-foreground">
			{source && items.length > 0 && data && <span className="tabular-nums">{t("home.source.asked", { when: relative(data.fetchedAt, intl) })}</span>}
			{source && <CardAction icon={ArrowClockwiseIcon} label={t(isAsking ? "home.source.asking" : "home.source.ask")} busy={isAsking} onClick={retry} />}
			{more && (
				<Link
					to={more.to}
					className={cn(FOCUS_RING, "inline-flex items-center gap-1.5 rounded-sm font-medium text-foreground underline-offset-4 hover:underline")}
				>
					{t(more.key)}
					<ArrowRightIcon aria-hidden weight="bold" className="size-3" />
				</Link>
			)}
		</div>
	);
}
