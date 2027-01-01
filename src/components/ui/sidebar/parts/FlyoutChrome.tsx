import { flyoutKanji, flyoutLine } from "../utils/flyoutMeta.ts";
import usePowerRule from "@/components/pages/Downloads/utils/usePowerRule.ts";
import { POWER_TEXT } from "../utils/transferFormat.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { EASE_OUT_STRONG, FLYOUT_ROW } from "../utils/motion.ts";
import { m, type Variants } from "motion/react";
import useLiveTransfers from "@/utils/hooks/useLiveTransfers.ts";
import { cn } from "@/utils/functions/helpers.ts";
import FlyoutBody from "./FlyoutBody.tsx";
import FlyoutChildList from "./FlyoutChildList.tsx";

import type { SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { FlyoutData, SidebarData, SidebarItemDef } from "@/types/nav.ts";
import { useMemo, type ReactNode } from "react";

type FlyoutChromeProps = {
	item: SidebarItemDef;
	data: SidebarData;
	season: SceneTheme | null;
	activeChildId?: string;
	/** A child link was picked. */
	onPick: () => void;
	/** Escape / ArrowLeft in the child list. */
	onReturn: () => void;
};

const HEADER: Variants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: FLYOUT_ROW.duration, ease: EASE_OUT_STRONG } } };

/**
 * The Enten face of a rail flyout: icon tile, Mincho title with its kanji, a
 * one-line meaning or live summary, an ink rule with the season stamp, then the
 * item's children as selectable links (when it has any), then its flyout slot rows. A large kanji sits behind it all as a watermark.
 *
 * Trap: the header and rows read `hidden` / `show` from the keyed wrapper in
 * `RailFlyout`; they never animate on their own.
 *
 * Trap: the sidebar's data comes without the numbers of the transfers. The card adds them here, where it is the only thing they draw again.
 *
 * @example
 * ```tsx
 * <FlyoutChrome item={flyout.item} data={data} season={season} />
 * ```
 */
export default function FlyoutChrome({ item, data: still, season, activeChildId, onPick, onReturn }: FlyoutChromeProps): ReactNode {
	// Hooks
	const { tone, sentence } = usePowerRule();
	const transfers = useLiveTransfers();
	const t = useT();

	// Memoized Constants
	const data = useMemo((): FlyoutData => ({ ...still, transfers }), [still, transfers]);

	// Constants
	const Icon = item.icon;
	const kanji = flyoutKanji(item);
	const slot = item.flyout;
	const kids = item.children ?? [];

	return (
		<div className="relative isolate">
			<span
				aria-hidden
				className="pointer-events-none absolute inset-x-0 top-0 -z-1 h-16 bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--primary)_10%,transparent),transparent)]"
			/>
			{kanji !== undefined && (
				<span
					aria-hidden
					className="pointer-events-none absolute -right-1.5 -bottom-4 -z-1 font-heading text-[92px] leading-none font-bold text-primary/[0.07] select-none"
				>
					{kanji.slice(0, 1)}
				</span>
			)}
			<m.header variants={HEADER} className="flex items-start gap-3 px-3.5 pt-3 pb-2.5">
				<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary ring-1 ring-primary/20 ring-inset">
					<Icon weight="fill" className="size-4.5" />
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline gap-2">
						<span className="font-heading text-[16px] leading-tight font-bold">{item.label}</span>
						{kanji !== undefined && <span className="font-heading text-[12px] tracking-[0.25em] text-primary/80">{kanji}</span>}
						{item.shortcut !== undefined && (
							<kbd className="ml-auto rounded-[5px] border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
								{item.shortcut}
							</kbd>
						)}
					</div>
					<p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{flyoutLine(item, data, t)}</p>
					{slot?.power === true && <p className={cn("mt-0.5 text-[11px] leading-snug font-medium", POWER_TEXT[tone])}>{sentence}</p>}
				</div>
			</m.header>
			{(slot !== undefined || kids.length > 0) && (
				<>
					<div aria-hidden className="flex items-center gap-2 px-3.5">
						<span className="h-px flex-1 bg-[linear-gradient(90deg,color-mix(in_oklab,var(--primary)_55%,transparent),transparent)]" />
						{season !== null && <span className="font-heading text-[10px] leading-none tracking-[0.2em] text-muted-foreground/70">{season.labelJa}</span>}
					</div>
					<div className="px-2 pt-1.5 pb-2.5">
						{kids.length > 0 && <FlyoutChildList kids={kids} activeChildId={activeChildId} onPick={onPick} onReturn={onReturn} />}
						{slot !== undefined && (
							<div className={cn(kids.length > 0 && "mt-1.5 border-t border-border/60 pt-1.5")}>
								<FlyoutBody slot={slot} item={item} data={data} />
							</div>
						)}
					</div>
				</>
			)}
		</div>
	);
}
