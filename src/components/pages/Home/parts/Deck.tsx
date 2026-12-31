import { SPRING_SOFT } from "@/components/ui/animated/shared/motion-presets.ts";
import { itemKey, itemPath, noteText, unitTag } from "../utils/words.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useSize from "../utils/useSize.ts";
import { Arrive } from "./Entrance.tsx";
import { Link } from "react-router";
import { m } from "motion/react";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

type DeckProps = {
	mode: Mode;
	items: ReadonlyArray<HomeBlockItem>;
	/** What stands beside the front one. Its names and facts, when left out. */
	detail?: (item: HomeBlockItem) => ReactNode;
};

/** How many show behind the front one, and how much of each, in percent of a card. */
const BEHIND = 5;
const STEP = 26;

/** A card where the fan has the row to itself, in pixels: `--wide` under `@2xl`. */
const NARROW_CARD = 136;

const TURN = cn(
	FOCUS_RING,
	"grid size-10 place-items-center rounded-full border border-border bg-card/80 text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10",
);

/**
 * One at a time, with the next ones fanned out behind it: for a section you take one thing from. The arrows go round, and pressing a card in
 * the fan brings it to the front.
 *
 * The fan is for the eye and the pointer. What it shows is said beside it, and the arrows are what the keyboard and a screen reader use.
 *
 * @example
 * ```tsx
 * <Deck mode="anime" items={items} />
 * ```
 */
export default function Deck({ mode, items, detail }: DeckProps): ReactNode {
	// State
	/** By key, not by place: a refresh may put another one before it. */
	const [picked, setPicked] = useState<string | null>(null);

	// Hooks
	const words = useIntl();
	const { t } = words;
	const [ref, { width }] = useSize<HTMLDivElement>();

	// Constants
	const count = items.length;
	const at = Math.max(
		0,
		items.findIndex((item) => itemKey(item) === picked),
	);
	const front = items[at];
	// The last one waits out of sight on the left, where a card goes when it is turned. Of three or fewer each one stays in the fan.
	const room = width === 0 ? BEHIND : Math.max(1, Math.floor((width / NARROW_CARD - 1) / (STEP / 100)));
	const behind = Math.min(BEHIND, room, count > 3 ? count - 2 : count - 1);

	// Functions
	function turn(by: -1 | 1): void {
		const next = items[(at + by + count) % count];
		if (next) setPicked(itemKey(next));
	}

	if (!front) return null;
	const facts = [front.unit && unitTag(front.unit.number, mode, front.unit.kind), noteText(front.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<div ref={ref} className="flex flex-col gap-5 @2xl:flex-row @2xl:gap-9">
			<ul
				aria-hidden
				style={{ "--fan": 1 + (behind * STEP) / 100 } as CSSProperties}
				className="relative isolate m-0 h-[calc(var(--wide)*1.5)] w-[calc(var(--wide)*var(--fan))] max-w-full shrink-0 list-none p-0 [--wide:8.5rem] @2xl:[--wide:12.5rem]"
			>
				{items.map((item, index) => {
					const depth = (index - at + count) % count;
					const turned = depth === count - 1 && depth > behind;
					const seen = depth <= behind;
					const key = itemKey(item);
					const card = "relative block size-full overflow-hidden rounded-(--pic,18px) shadow-[0_18px_34px_-18px_rgb(0_0_0/0.7)] ring-1 ring-foreground/10";
					const face = (
						<>
							<Cover item={item} className="size-full" />
							<span
								className="absolute inset-0 bg-black transition-opacity duration-300"
								style={{ opacity: depth === 0 || turned ? 0 : 0.12 + depth * 0.09 }}
							/>
						</>
					);
					return (
						<Arrive
							key={key}
							style={{ zIndex: turned ? count + 1 : count - depth }}
							className={cn("absolute top-0 left-0 h-full w-(--wide)", !seen && "pointer-events-none")}
						>
							<m.div
								initial={false}
								animate={{ x: turned ? "-20%" : `${Math.min(depth, behind) * STEP}%`, opacity: seen ? 1 : 0 }}
								transition={SPRING_SOFT}
								className="size-full"
							>
								{depth === 0 ? (
									<Link to={itemPath(item)} tabIndex={-1} className={card}>
										{face}
									</Link>
								) : (
									<button type="button" data-looks tabIndex={-1} onClick={(): void => setPicked(key)} className={cn(card, "cursor-pointer")}>
										{face}
									</button>
								)}
							</m.div>
						</Arrive>
					);
				})}
			</ul>
			<div className="flex min-w-0 flex-1 flex-col justify-between gap-5 @2xl:py-2">
				{/* As tall for a short name as for a long one, or the arrows move under the pointer. */}
				<div aria-live={detail ? undefined : "polite"} className="min-h-31 max-w-xl">
					<m.div key={itemKey(front)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: "easeOut" }}>
						{detail ? (
							detail(front)
						) : (
							<>
								{front.native && front.native !== front.title && (
									<p className="mb-1.5 truncate font-heading text-[13px] text-muted-foreground">{front.native}</p>
								)}
								<Link
									to={itemPath(front)}
									title={front.title}
									className={cn(
										FOCUS_RING,
										"line-clamp-2 rounded-sm font-heading text-[26px] leading-tight font-bold text-balance underline-offset-4 hover:underline",
									)}
								>
									{front.title}
								</Link>
								{facts && <p className="mt-2 line-clamp-2 text-[14px] text-muted-foreground tabular-nums">{facts}</p>}
								{front.progress !== undefined && (
									<span aria-hidden className="mt-4 block h-1 max-w-72 overflow-hidden rounded-full bg-foreground/12">
										<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${front.progress})` }} />
									</span>
								)}
							</>
						)}
					</m.div>
				</div>
				{count > 1 && (
					<div data-looks className="flex items-center gap-3">
						<button type="button" title={t("home.deck.back")} aria-label={t("home.deck.back")} onClick={(): void => turn(-1)} className={TURN}>
							<CaretLeftIcon aria-hidden weight="bold" className="size-4" />
						</button>
						<button type="button" title={t("home.deck.next")} aria-label={t("home.deck.next")} onClick={(): void => turn(1)} className={TURN}>
							<CaretRightIcon aria-hidden weight="bold" className="size-4" />
						</button>
						<span className="ml-1 text-[13px] text-muted-foreground tabular-nums">{t("home.deck.place", { at: at + 1, count })}</span>
					</div>
				)}
			</div>
		</div>
	);
}
