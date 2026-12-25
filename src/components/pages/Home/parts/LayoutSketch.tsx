import { isWide } from "../utils/looks.ts";
import { sectionKind } from "../utils/catalog.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlockType } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

const INK = "bg-foreground/10";

/** The shape of a section, for a gallery card with no covers to show yet. Decorative. */
export default function LayoutSketch({ type }: { type: HomeBlockType }): ReactNode {
	// Constants
	const { layout } = sectionKind(type);
	const ticket = type === "source_latest" || type === "recently_downloaded";

	return (
		<span aria-hidden className="block h-24">
			{layout === "hero" ? (
				<span className={cn(INK, "flex h-full items-end justify-between rounded-[14px] p-3")}>
					<span className="flex w-1/2 flex-col gap-1.5">
						<span className="h-2.5 rounded-full bg-foreground/20" />
						<span className="h-2 w-2/3 rounded-full bg-foreground/15" />
						<span className="mt-1.5 h-4 w-1/2 rounded-full bg-primary/50" />
					</span>
					<span className="h-full w-12 rounded-[8px] bg-foreground/20" />
				</span>
			) : layout === "list" ? (
				<span className="flex h-full flex-col justify-between">
					{[0, 1, 2].map((row) => (
						<span key={row} className="flex items-center gap-2.5">
							{type === "airing_today" ? (
								<span className={cn("size-2.5 rounded-full", row === 0 ? "bg-primary/60" : "ring-2 ring-primary/50 ring-inset")} />
							) : (
								<span className={cn(INK, "h-7 w-5 rounded-[5px]")} />
							)}
							<span className={cn(INK, "h-2 flex-1 rounded-full")} />
							{type !== "airing_today" &&
								Array.from({ length: row + 1 }, (_, pip) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: the dots are all the same and never move.
									<span key={pip} className="size-1.5 rounded-full bg-primary/50" />
								))}
						</span>
					))}
				</span>
			) : ticket ? (
				<span className="grid h-full grid-cols-2 gap-2">
					{[0, 1, 2, 3].map((place) => (
						<span key={place} className={cn(INK, "flex items-center gap-2 rounded-[10px] px-2")}>
							<span className="h-7 w-5 rounded-[4px] bg-foreground/20" />
							<span className="h-1.5 flex-1 rounded-full bg-foreground/20" />
						</span>
					))}
				</span>
			) : isWide(type) ? (
				<span className="grid h-full grid-cols-2 items-center gap-2.5">
					{[0.7, 0.3].map((part) => (
						<span key={part} className={cn(INK, "relative aspect-16/9 overflow-hidden rounded-[12px]")}>
							<span className="absolute inset-x-0 bottom-0 h-1 origin-left bg-primary/60" style={{ transform: `scaleX(${part})` }} />
						</span>
					))}
				</span>
			) : (
				<span className="flex h-full gap-2">
					{[1, 2, 3, 4].map((place) => (
						<span key={place} className={cn(INK, "relative grid aspect-2/3 h-full place-items-center rounded-[10px]")}>
							{type === "plan_list" && <span className="font-heading text-[15px] font-bold text-primary/60">{place}</span>}
						</span>
					))}
				</span>
			)}
		</span>
	);
}
