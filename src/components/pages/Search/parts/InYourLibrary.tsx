import { countText } from "@/components/pages/Library/utils/words.ts";
import { shelfPath } from "@/components/pages/Library/utils/shelf.ts";
import Cover from "@/components/pages/Home/parts/Cover.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BooksIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The series of the library a search names (F168), over its results: open one instead of looking for it again.
 *
 * @example
 * ```tsx
 * <InYourLibrary items={libraryMatches(items, "frieren")} />
 * ```
 */
export default function InYourLibrary({ items }: { items: ReadonlyArray<LibraryItem> }): ReactNode {
	// Hooks
	const t = useT();

	if (items.length === 0) return null;

	return (
		<section aria-label={t("search.library.title")} data-library-first className="mb-5 rounded-[20px] border border-primary/30 bg-primary/[0.05] p-3.5">
			<p className="mb-2.5 flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
				<BooksIcon aria-hidden weight="fill" className="size-3.5 shrink-0 text-primary" />
				{t("search.library.title")}
			</p>
			<ul className="m-0 flex list-none flex-wrap gap-2 p-0">
				{items.map((item) => (
					<li key={item.seriesId} className="max-w-full min-w-0">
						<Link
							title={item.title}
							to={shelfPath(item)}
							className={cn(
								FOCUS_RING,
								"flex max-w-72 items-center gap-2.5 rounded-xl border border-border/70 bg-card py-1.5 pr-3.5 pl-1.5 transition-colors hover:border-primary/50",
							)}
						>
							<Cover
								item={{
									title: item.title,
									seriesId: item.seriesId,
									poster: item.cover ?? undefined,
									color: item.coverColor ?? undefined,
									native: item.titleNative ?? undefined,
								}}
								className="h-10 w-7 shrink-0 rounded-md"
							/>
							<span className="min-w-0">
								<span className="block truncate text-[13.5px] font-semibold">{item.title}</span>
								<span className="block truncate text-[12px] text-muted-foreground tabular-nums">
									{[
										item.status === "planning" && item.done === 0 ? t("search.library.planned") : countText(item, t),
										item.onDisk > 0 && t("home.note.on_disk", { count: item.onDisk }),
									]
										.filter(Boolean)
										.join(" · ")}
								</span>
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
