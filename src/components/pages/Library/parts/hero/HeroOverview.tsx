import { READY, isJust } from "../../utils/stand.ts";
import { closest, leftOf, pickUp, shelfPath, waitingMinutes } from "../../utils/shelf.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import LastOn from "./LastOn.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";
import type { Mode } from "@/types/common.ts";

type HeroOverviewProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	/** The filter in the address, from `filterText`. */
	filtered: string;
	/** Shows only what is ready on the shelf, or everything again. */
	onReady: () => void;
};

/**
 * The library in a sentence: what can be watched or read now without getting anything, how long that is, and which series is closest to its end.
 *
 * With nothing on this computer it says how the shelf stands, and goes on with the last series instead.
 *
 * @example
 * ```tsx
 * <HeroOverview mode="anime" items={items} filtered="" onReady={toggle} />
 * ```
 */
export default function HeroOverview({ mode, items, filtered, onReady }: HeroOverviewProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const ready = items.filter((item) => item.waiting > 0);
	const count = ready.reduce((sum, { waiting }) => sum + waiting, 0);
	const open = items.filter(({ status }) => status === "current" || status === "repeating").length;
	const last = pickUp(items);
	const end = closest(items);
	const only = isJust(filtered, READY);

	return (
		<section aria-label={t("library.hero.label")}>
			<InkHeroCopy
				titleAs="h2"
				descriptionOnMobile
				eyebrow={t(count > 0 ? "library.hero.ready.eyebrow" : "library.hero.shelf")}
				title={
					count > 0 ? (
						<>
							<span className="block">{t("library.hero.ready", { mode, count })}</span>
							<InkAccent>{t("library.hero.time", { count: Math.round(waitingMinutes(items) / 60) })}</InkAccent>
						</>
					) : (
						<>
							<span className="block">{t("library.hero.stands", { count: items.length })}</span>
							<InkAccent>{t("library.hero.open", { count: open })}</InkAccent>
						</>
					)
				}
			>
				{count > 0 && `${t("library.hero.in", { count: ready.length })} `}
				{end && (
					<>
						{t("library.hero.closest")}{" "}
						<Link
							to={shelfPath(end)}
							className={cn(
								FOCUS_RING,
								"rounded-sm font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-current",
							)}
						>
							{end.title}
						</Link>
						<span className="whitespace-nowrap">{`, ${t("library.hero.left", { count: leftOf(end) })}`}</span>
					</>
				)}
			</InkHeroCopy>
			<div className="mt-5 flex min-w-0 flex-wrap items-center gap-2">
				{count > 0 && (
					<button
						type="button"
						data-ready
						onClick={onReady}
						aria-pressed={only}
						className={cn(
							FOCUS_RING,
							"inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
						)}
					>
						{t(only ? "library.hero.showAll" : "library.hero.showReady")}
					</button>
				)}
				{last && <LastOn item={last} main={count === 0} />}
			</div>
		</section>
	);
}
