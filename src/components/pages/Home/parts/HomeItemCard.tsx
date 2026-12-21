import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SafetyBadge } from "@/types/common.ts";
import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type HomeItemCardProps = { item: HomeBlockItem; layout: "hero" | "carousel" | "grid" | "list" };

/** Poster, or the title on a plain tile. A list row without a poster has no cover. */
function HomeItemCover({ item, layout }: HomeItemCardProps): ReactNode {
	// Constants
	const isList = layout === "list";
	const isHero = layout === "hero";

	if (item.poster) {
		return (
			<img
				src={item.poster}
				alt=""
				className={cn("object-cover", isList ? "size-14 shrink-0 rounded-xl" : "aspect-2/3 w-full", isHero && "aspect-21/9 max-h-64")}
			/>
		);
	}
	if (isList) return null;
	return (
		<div className={cn("flex items-end bg-muted/60 p-3", isHero ? "aspect-21/9 max-h-64" : "aspect-2/3")}>
			<p className="line-clamp-3 text-[13px] font-medium text-muted-foreground">{item.title}</p>
		</div>
	);
}

/**
 * One Home item: poster or title tile, optional Safety badge.
 *
 * @example
 * ```tsx
 * <HomeItemCard item={item} layout="grid" />
 * ```
 */
export default function HomeItemCard({ item, layout }: HomeItemCardProps): ReactNode {
	// Constants
	const badge = (item.safetyBadge ?? undefined) as SafetyBadge | undefined;
	const isList = layout === "list";
	const isHero = layout === "hero";

	return (
		<article
			className={cn(
				"overflow-hidden rounded-2xl border border-border/60 bg-card/70",
				isHero && "min-h-48 sm:min-h-64",
				isList && "flex items-center gap-3 p-3",
				!isList && "flex flex-col",
			)}
		>
			<HomeItemCover item={item} layout={layout} />
			<div className={cn("min-w-0", isList ? "flex-1" : "space-y-1 p-3")}>
				<p className="truncate text-[13.5px] font-medium text-foreground">{item.title}</p>
				{(item.subtitle || badge) && (
					<div className="flex flex-wrap items-center gap-2">
						{item.subtitle && <p className="truncate text-[12px] text-muted-foreground">{item.subtitle}</p>}
						{badge && badge !== "unchecked" && <SafetyBadgeChip badge={badge} />}
					</div>
				)}
			</div>
		</article>
	);
}
