import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m, useReducedMotion } from "motion/react";

import type { ReactNode } from "react";

/** Page numbers around the current one, with gaps: 1 … 4 5 6 … 12. Zero-based in, one-based out. */
function pageNumbers(page: number, pages: number): Array<number | "gap"> {
	if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
	const shown = [...new Set([1, pages, page, page + 1, page + 2])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
	const out: Array<number | "gap"> = [];
	for (const n of shown) {
		const last = out[out.length - 1];
		if (typeof last === "number" && n - last > 1) out.push("gap");
		out.push(n);
	}
	return out;
}

/** How far the pill is from the first number, in rem: a number is 2 wide, a gap 1.25, and 0.25 lies between them. */
function pillAt(numbers: ReadonlyArray<number | "gap">, page: number): number {
	return numbers.slice(0, numbers.indexOf(page + 1)).reduce<number>((sum, n) => sum + (n === "gap" ? 1.5 : 2.25), 0);
}

type PagerProps = {
	/** Zero-based. */
	page: number;
	pages: number;
	total: number;
	size: number;
	/** Names the landmark: the group's title. */
	label: string;
	onPage: (page: number) => void;
	/** After the count, on its side of the row (Fresh's *Show fewer*). */
	extra?: ReactNode;
};

/**
 * A group's count and its page buttons (RC-11): "21–40 of 63" on the left, ‹ 1 2 3 › on the right, one pill gliding to the page turned
 * to. Trap: no `layoutId` for the pill. It goes by the window, so a list that gets shorter sent it flying. With one page it is the count alone, so a group still says how many it holds.
 *
 * @example
 * ```tsx
 * <Pager page={0} pages={4} total={63} size={20} label="Episode by episode" onPage={turn} />
 * ```
 */
export default function Pager({ page, pages, total, size, label, onPage, extra }: PagerProps): ReactNode {
	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const reduced = Boolean(useReducedMotion());

	// Constants
	// A landmark only when there is somewhere to go.
	const Shell = pages > 1 ? "nav" : "div";
	const numbers = pageNumbers(page, pages);
	const from = page * size + 1;
	const to = Math.min(total, from + size - 1);
	const step =
		"grid size-8 place-items-center rounded-full text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

	return (
		<Shell aria-label={pages > 1 ? label : undefined} className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-1 pt-3 pb-2">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<m.p
					key={`${from}-${to}`}
					initial={reduced ? false : { opacity: 0, y: 4 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.25, ease: MOTION_EASE_SMOOTH }}
					className="text-[12.5px] text-muted-foreground tabular-nums"
				>
					{t("search.pager.range", { from: intl.formatNumber(from), to: intl.formatNumber(to), total: intl.formatNumber(total) })}
				</m.p>
				{extra}
			</div>
			{/* One page: the count alone, so the group still says how many it holds. */}
			{pages > 1 && (
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label={t("search.pager.previous")}
						aria-disabled={page === 0}
						onClick={(): void => {
							if (page > 0) onPage(page - 1);
						}}
						className={cn(step, page === 0 ? "cursor-default text-muted-foreground/40" : "text-foreground hover:bg-foreground/6")}
					>
						<CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />
					</button>
					<div className="relative flex items-center gap-1">
						{/* One pill that glides to the page you turned to. */}
						<m.span
							aria-hidden
							initial={false}
							animate={{ x: `${String(pillAt(numbers, page))}rem` }}
							transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 38 }}
							className="absolute top-0 left-0 size-8 rounded-full bg-primary"
						/>
						{numbers.map((n, index) =>
							n === "gap" ? (
								// biome-ignore lint/suspicious/noArrayIndexKey: a gap has no identity of its own.
								<span key={`gap-${index}`} aria-hidden className="w-5 text-center text-muted-foreground">
									…
								</span>
							) : (
								<button
									key={n}
									type="button"
									aria-current={n - 1 === page ? "page" : undefined}
									aria-label={t("search.pager.page", { n })}
									onClick={(): void => onPage(n - 1)}
									className={cn("relative", step, n - 1 === page ? "font-semibold text-primary-foreground" : "text-foreground hover:bg-foreground/6")}
								>
									{n}
								</button>
							),
						)}
					</div>
					<button
						type="button"
						aria-label={t("search.pager.next")}
						aria-disabled={page >= pages - 1}
						onClick={(): void => {
							if (page < pages - 1) onPage(page + 1);
						}}
						className={cn(step, page >= pages - 1 ? "cursor-default text-muted-foreground/40" : "text-foreground hover:bg-foreground/6")}
					>
						<CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
					</button>
				</div>
			)}
		</Shell>
	);
}
