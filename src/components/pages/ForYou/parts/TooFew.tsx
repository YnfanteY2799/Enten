import { BooksIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

/**
 * For you before there is enough to go by: how many finished series are missing, why, and how to add the ones seen before Enten.
 *
 * @example
 * ```tsx
 * <TooFew mode="anime" finished={2} needed={5} />
 * ```
 */
export default function TooFew({ mode, finished, needed }: { mode: Mode; finished: number; needed: number }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<KaomojiEmpty
			kind="foryou"
			mascot="tasting"
			className="pt-6 pb-4"
			line={t("foryou.few", { mode, count: needed - finished })}
			hint={t("foryou.few.hint", { mode, needed })}
			action={
				<div className="flex flex-col items-center gap-5">
					<ol role="img" aria-label={t("foryou.few.count", { count: finished, needed })} className="m-0 flex list-none gap-2 p-0">
						{Array.from({ length: needed }, (_, place) => (
							<li
								key={`seal-${String(place)}`}
								className={cn(
									"grid size-9 place-items-center rounded-[10px] text-[14px] tabular-nums",
									place < finished ? "bg-primary text-primary-foreground" : "border border-dashed border-foreground/25 text-muted-foreground",
								)}
							>
								{place < finished ? <CheckIcon weight="bold" className="size-4" /> : place + 1}
							</li>
						))}
					</ol>
					<p className="max-w-[46ch] text-[13.5px] text-pretty text-muted-foreground">{t("foryou.few.before", { mode })}</p>
					<div className="flex flex-wrap justify-center gap-2">
						<Link to="/Library" className={ACTION}>
							<BooksIcon aria-hidden weight="bold" className="size-3.5" />
							{t("nav.library")}
						</Link>
						<Link to="/Search" className={ACTION}>
							<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
							{t("nav.search")}
						</Link>
					</div>
				</div>
			}
		/>
	);
}
