import { savedSearchesNotify, savedSearchesOptions, savedSearchesRemove, type SavedSearch } from "@/api/Search/index.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, BellSlashIcon, XIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { KIND_LABEL, qualityLabel } from "./SearchQuickFilters.tsx";
import { kindFromBatches } from "../utils/index.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SavedSearchesProps = {
	mode: Mode;
	/** Source names by id, to name the sources a saved search keeps to. */
	sourceNames: Record<string, string>;
	onRun: (saved: SavedSearch) => void;
};

/** The filters a saved search carries, named as their chips name them: "1080p", "Trusted only", "Spanish dub". Defaults are left out. */
function savedFilterNames(saved: SavedSearch, mode: Mode, sourceNames: Record<string, string>, t: ReturnType<typeof useT>): Array<string> {
	const { resolution, group, trustedOnly, minSeeders, batches, audio, subs, sort, sources } = saved.filters;
	const kind = kindFromBatches(batches);
	const pair = (label: string, value: string): string => t("search.saved.pair", { label, value });
	return [
		resolution ? qualityLabel(resolution, t) : null,
		kind === "all" ? null : t(KIND_LABEL[mode][kind]),
		audio ? t(`search.filters.audio.${audio}`) : null,
		subs ? pair(t(mode === "anime" ? "search.lang.subs" : "search.lang.translation"), t(`search.filters.subs.${subs}`)) : null,
		trustedOnly === true ? t("search.filters.trusted") : null,
		(minSeeders ?? 0) > 0 ? t("search.filters.seederFloor", { n: minSeeders ?? 0 }) : null,
		group?.trim() ? pair(t("search.filters.group"), group.trim()) : null,
		sort && sort !== "seeders" ? pair(t("search.filters.sort"), t(`search.filters.sort.${sort}`)) : null,
		sources && sources.length > 0 ? sources.map((id) => sourceNames[id] ?? id).join(", ") : null,
	].filter((name): name is string => name !== null);
}

/**
 * Saved searches (F70) on the open page: one line each, the words as a link that runs them with their filters, the filters named after
 * them, the bell and ×. Hidden while there are none; *Save search* at the end of the filters adds them (words are needed; filters alone are
 * not saved).
 *
 * @example
 * ```tsx
 * <SavedSearches mode="anime" sourceNames={{ nyaa: "Nyaa" }} onRun={run} />
 * ```
 */
export default function SavedSearches({ mode, sourceNames, onRun }: SavedSearchesProps): ReactNode {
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
								<div className="min-w-0 flex-1">
									<p className="text-[14.5px] text-foreground/75">
										<button
											type="button"
											onClick={(): void => onRun(item)}
											className="font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
										>
											{item.query}
										</button>
										{savedFilterNames(item, mode, sourceNames, t).map((name) => (
											<span key={name}>
												<span aria-hidden className="px-1.5 text-muted-foreground">
													·
												</span>
												{name}
											</span>
										))}
									</p>
									<p className="mt-0.5 text-[12.5px] text-muted-foreground">{t(item.notify ? "search.saved.lineOn" : "search.saved.lineOff")}</p>
								</div>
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
