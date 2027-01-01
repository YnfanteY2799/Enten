import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretDownIcon } from "@phosphor-icons/react";
import Pager from "./Pager.tsx";

import type { ReactNode } from "react";

type FreshFootProps = {
	/** Every release is open, a page at a time. */
	all: boolean;
	page: number;
	pages: number;
	total: number;
	/** Releases per page once all are open. */
	size: number;
	/** How many show while they are not. */
	newest: number;
	onPage: (page: number) => void;
	onAll: () => void;
	onNewest: () => void;
};

/**
 * Under the fresh releases: *Show all*, or the pages and *Show only the newest*. Nothing when the first ones are all there is.
 *
 * @example
 * ```tsx
 * <FreshFoot all={all} page={0} pages={4} total={71} size={20} newest={5} onPage={turn} onAll={showAll} onNewest={showNewest} />
 * ```
 */
export default function FreshFoot({ all, page, pages, total, size, newest, onPage, onAll, onNewest }: FreshFootProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();

	if (all) {
		return (
			<Pager
				page={page}
				pages={pages}
				total={total}
				size={size}
				label={t("search.fresh.title")}
				onPage={onPage}
				extra={
					<button
						type="button"
						onClick={onNewest}
						className="rounded-sm text-[12.5px] font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						{t("search.fresh.fewer")}
					</button>
				}
			/>
		);
	}
	if (total <= newest) return null;
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-1 pt-3 pb-2">
			<p className="text-[12.5px] text-muted-foreground tabular-nums">
				{t("search.fresh.newest", { shown: intl.formatNumber(newest), total: intl.formatNumber(total) })}
			</p>
			<button
				type="button"
				onClick={onAll}
				className="-my-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
			>
				{t("search.fresh.all", { total: intl.formatNumber(total) })}
				<CaretDownIcon aria-hidden weight="bold" className="size-3.5" />
			</button>
		</div>
	);
}
