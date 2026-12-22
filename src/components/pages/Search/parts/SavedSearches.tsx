import { savedSearchesNotify, savedSearchesOptions, savedSearchesRemove, type SavedSearch } from "@/api/Search/index.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, BellSlashIcon, XIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SavedSearchesProps = {
	mode: Mode;
	onRun: (saved: SavedSearch) => void;
};

/** Filters a saved search carries beyond its words, for the "with two filters" count. */
export function savedFilterCount(saved: SavedSearch): number {
	const { resolution, group, trustedOnly, minSeeders, batches, audio, subs, sort, sources } = saved.filters;
	return [
		Boolean(resolution),
		Boolean(group),
		trustedOnly === true,
		(minSeeders ?? 0) > 0,
		batches === true || batches === false,
		Boolean(audio),
		Boolean(subs),
		sort !== undefined && sort !== "seeders",
		(sources?.length ?? 0) > 0,
	].filter(Boolean).length;
}

/**
 * Saved searches (F70) on the open page: one line each, the query as a link that runs it with its filters, the bell and ×.
 * Hidden while there are none; *Save search* on the filter strip adds them.
 *
 * @example
 * ```tsx
 * <SavedSearches mode="anime" onRun={run} />
 * ```
 */
export default function SavedSearches({ mode, onRun }: SavedSearchesProps): ReactNode {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const reduced = Boolean(useReducedMotion());
	const options = savedSearchesOptions(mode);
	const { data: saved = [] } = useQuery(options);

	// Mutations
	const bell = useMutation({
		mutationFn: ({ id, notify }: { id: number; notify: boolean }) => savedSearchesNotify(mode, id, notify),
		onSuccess: (next) => client.setQueryData(options.queryKey, next),
	});
	const remove = useMutation({
		mutationFn: (id: number) => savedSearchesRemove(mode, id),
		onSuccess: (next) => client.setQueryData(options.queryKey, next),
	});

	if (saved.length === 0) return null;

	return (
		<section aria-labelledby="saved-searches" className="flex flex-col">
			<h2 id="saved-searches" className="mb-2 flex items-baseline gap-2 font-heading text-[24px] font-semibold text-foreground">
				{t("search.saved.title")}
				<span aria-hidden className="font-heading text-[12px] font-normal tracking-[0.2em] text-primary">
					保存
				</span>
			</h2>
			<ul className="flex flex-col">
				<AnimatePresence initial={false}>
					{saved.map((item) => (
						<m.li
							key={item.id}
							initial={{ height: 0, opacity: 0 }}
							animate={{ height: "auto", opacity: 1 }}
							exit={{ height: 0, opacity: 0 }}
							transition={reduced ? { duration: 0 } : { duration: 0.32, ease: MOTION_EASE_SMOOTH }}
							className="overflow-clip border-b border-border/60 last:border-b-0"
						>
							<div className="flex items-center gap-3 py-3.5">
								<p className="min-w-0 flex-1 text-[14.5px] text-muted-foreground">
									<button
										type="button"
										onClick={(): void => onRun(item)}
										className="font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
									>
										{item.query}
									</button>
									{t(item.notify ? "search.saved.lineOn" : "search.saved.lineOff", { n: savedFilterCount(item) })}
								</p>
								<button
									type="button"
									aria-pressed={item.notify}
									aria-label={t(item.notify ? "search.saved.bellOff" : "search.saved.bellOn", { query: item.query })}
									onClick={(): void => bell.mutate({ id: item.id, notify: !item.notify })}
									className={cn(
										"grid size-9 place-items-center rounded-full transition-colors hover:bg-foreground/6",
										item.notify ? "text-primary" : "text-muted-foreground hover:text-foreground",
									)}
								>
									{item.notify ? <BellIcon aria-hidden weight="fill" className="size-4.5" /> : <BellSlashIcon aria-hidden className="size-4.5" />}
								</button>
								<button
									type="button"
									aria-label={t("search.saved.remove", { query: item.query })}
									onClick={(): void => remove.mutate(item.id)}
									className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
								>
									<XIcon aria-hidden weight="bold" className="size-4" />
								</button>
							</div>
						</m.li>
					))}
				</AnimatePresence>
			</ul>
		</section>
	);
}
