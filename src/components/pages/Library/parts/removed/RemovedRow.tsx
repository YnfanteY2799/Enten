import { relative } from "@/components/pages/Home/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { Link } from "react-router";

import type { RemovedSeries } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type RemovedRowProps = {
	mode: Mode;
	gone: RemovedSeries;
	/** It was brought back here just now. */
	back: boolean;
	/** It is on its way. */
	busy: boolean;
	onBack: () => void;
};

/**
 * One removed series: what it was like when it went, whether its files are still here, and *Bring it back*. One that is back has a link to its
 * page in the same line.
 *
 * Trap: the button stays when it is done, and is never `disabled`. Either would drop the focus.
 *
 * @example
 * ```tsx
 * <RemovedRow mode="anime" gone={gone} back={false} busy={false} onBack={bringBack} />
 * ```
 */
export default function RemovedRow({ mode, gone, back, busy, onBack }: RemovedRowProps): ReactNode {
	// Hooks
	const { t, intl, locale } = useIntl();

	// Constants
	const { title, seriesId, year, status, score, done, files, removedAt } = gone;
	const facts = [
		year,
		t(`library.status.${status}`, { mode }),
		done > 0 && t("library.removed.done", { count: done, mode }),
		score !== null && `★ ${score.toLocaleString(locale)}`,
	].filter(Boolean);

	return (
		<li data-removed={seriesId} className="flex items-center gap-3 border-b border-border/60 py-3.5 last:border-0 max-sm:flex-wrap">
			<ShelfPicture item={{ ...gone, banner: null, titleNative: null }} className="h-18 w-12 shrink-0 rounded-[8px]" />
			<div className="min-w-0 flex-1">
				<p title={title} className="truncate text-[15px] font-semibold">
					{title}
				</p>
				<p className="truncate text-[13px] text-foreground/80 tabular-nums">{facts.join(" · ")}</p>
				<p className="mt-0.5 text-[13px] text-pretty text-muted-foreground tabular-nums">
					{back ? (
						<Link
							to={`/Series/${seriesId}`}
							className={cn(
								FOCUS_RING,
								"rounded-sm font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary",
							)}
						>
							{t("library.removed.open")}
						</Link>
					) : (
						`${t("library.removed.when", { when: relative(removedAt, intl) })} ${t("library.removed.files", { count: files })}`
					)}
				</p>
			</div>
			<button
				type="button"
				data-bring-back
				onClick={onBack}
				aria-disabled={busy || back || undefined}
				aria-label={back ? t("library.removed.did", { name: title }) : t("library.removed.back.label", { name: title })}
				className={cn(
					FOCUS_RING,
					"h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition",
					busy && "opacity-45",
					back ? "cursor-default text-muted-foreground" : "bg-foreground text-background hover:opacity-88",
				)}
			>
				{t(back ? "library.removed.isBack" : "library.removed.back")}
			</button>
		</li>
	);
}
