import { ArrowRightIcon, DownloadSimpleIcon, FolderOpenIcon, MagnifyingGlassIcon, PlugsConnectedIcon, SquaresFourIcon, type Icon } from "@phosphor-icons/react";
import { formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import { revealDownload } from "@/components/pages/Downloads/utils/revealFiles.ts";
import SafetyBadgeChip from "@/components/ui/safety/SafetyBadgeChip.tsx";
import { itemKey, itemPath, noteText, unitTag } from "../utils/words.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import { useEffect, useState, type ReactNode } from "react";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import useCardOpen from "../utils/useCardOpen.ts";
import Cover from "./Cover.tsx";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type SpotlightProps = {
	mode: Mode;
	items: ReadonlyArray<HomeBlockItem>;
	/** There is a source to search. Without one, an empty Spotlight starts there. */
	hasSource: boolean;
	/** Its name, for the row of covers. */
	name: string;
};

/** How long each one stays. */
const TURN_MS = 8000;

const PRIMARY = cn(
	FOCUS_RING,
	"hover:bg-primary-hover inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-colors",
);

const SECONDARY = cn(
	FOCUS_RING,
	"inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-[14px] font-medium text-foreground transition-colors hover:bg-muted",
);

/** Why this one is in the light: the line over its title. */
function eyebrowKey(item: HomeBlockItem): string {
	if (item.torrentId !== undefined) return "home.spot.downloaded";
	if (item.note?.kind === "released") return "home.spot.released";
	if (item.note?.kind === "added") return "home.spot.added";
	return "home.spot.continue";
}

/** What an empty Spotlight says: a new Home needs a first step more than a blank picture. */
function Welcome({ mode, hasSource }: { mode: Mode; hasSource: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const First: Icon = hasSource ? MagnifyingGlassIcon : PlugsConnectedIcon;

	return (
		<>
			<InkHeroCopy titleAs="h2" descriptionOnMobile title={t("home.spot.empty.title", { mode })}>
				{t(hasSource ? "home.spot.empty.body" : "home.spot.empty.bodyNoSource", { mode })}
			</InkHeroCopy>
			<div className="mt-7 flex flex-wrap gap-3">
				<Link to={hasSource ? "/Search" : "/Sources"} className={PRIMARY}>
					<First aria-hidden weight="bold" className="size-4" />
					{t(hasSource ? "home.spot.empty.search" : "home.spot.empty.source")}
				</Link>
				<Link to="/Home/Sections" className={SECONDARY}>
					<SquaresFourIcon aria-hidden weight="bold" className="size-4" />
					{t("home.spot.empty.arrange")}
				</Link>
			</div>
		</>
	);
}

/** Of a download what it was parsed to, of a series its own name. */
function factsOf({ torrentId, parsed, sizeBytes, native }: HomeBlockItem): Array<string | null | undefined> {
	return torrentId === undefined ? [native] : [parsed?.group, qualityTags(parsed)[0], sizeBytes ? formatSizeBytes(sizeBytes) : null];
}

/** Go on with it, open its folder, or see all of it. */
function LitActions({ mode, item, unit }: { mode: Mode; item: HomeBlockItem; unit: string | null }): ReactNode {
	// Hooks
	const t = useT();
	const way = useCardOpen(item, mode);

	// Constants
	const { torrentId } = item;
	const download = torrentId !== undefined;
	const unknown = item.seriesId === undefined;
	/** Files that did not pass stay in quarantine: there is no folder to open. */
	const folder = download && item.safetyBadge !== "blocked" ? torrentId : null;

	return (
		<div className="mt-6 flex flex-wrap gap-3">
			{way && (
				<button type="button" onClick={way.open} className={PRIMARY}>
					<way.icon aria-hidden weight={way.busy ? "bold" : "fill"} className={cn("size-4", way.busy && "motion-safe:animate-spin")} />
					{wayText(item, mode, unit, t)}
				</button>
			)}
			{folder !== null && (
				<button type="button" onClick={(): void => void revealDownload(folder, t("downloads.folder.missing"))} className={PRIMARY}>
					<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
					{t("downloads.menu.folder")}
				</button>
			)}
			<Link to={itemPath(item)} className={folder === null && !way ? PRIMARY : SECONDARY}>
				{download ? (
					<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
				) : (
					unknown && <MagnifyingGlassIcon aria-hidden weight="bold" className="size-4" />
				)}
				{t(download ? "home.spot.open" : unknown ? "home.spot.find" : "home.spot.series")}
				{!download && <ArrowRightIcon aria-hidden weight="bold" className="size-3.5" />}
			</Link>
		</div>
	);
}

/** "Read Ch. 12", "Resume E4". */
function wayText(item: HomeBlockItem, mode: Mode, unit: string | null, t: IntlState["t"]): string {
	if (mode === "manga") return t("reader.read", { unit: item.unit ? unitName(item.unit, t) : "" });
	return t((item.progress ?? 0) > 0 ? "home.play.resume" : "home.play.watch", { unit: unit ?? "" });
}

/** The one in the light, in words. */
function Lit({ mode, item }: { mode: Mode; item: HomeBlockItem }): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;

	// Constants
	const note = noteText(item.note, mode, words);
	const { parsed, safetyBadge } = item;
	const unit = item.unit ? unitTag(item.unit.number, mode, item.unit.kind) : formatUnitTag(parsed, mode, t);
	const eyebrow = [t(eyebrowKey(item)), unit].filter(Boolean).join(" · ");
	const line = [...factsOf(item), note].filter(Boolean).join(" · ");

	return (
		<>
			<InkHeroCopy titleAs="h2" descriptionOnMobile eyebrow={eyebrow} title={<span className="line-clamp-2 pb-1">{item.title}</span>}>
				{line || undefined}
			</InkHeroCopy>
			{item.progress !== undefined && (
				<div className={cn(SMALL_TEXT_WASH, "mt-5 flex w-full max-w-sm items-center gap-4 text-[13px] font-medium text-foreground/80 tabular-nums")}>
					<DitherProgress motion="still" fraction={item.progress} label={item.title} className="text-primary" />
					{words.intl.formatNumber(item.progress, { style: "percent" })}
				</div>
			)}
			{safetyBadge && (
				<div className="mt-3">
					<SafetyBadgeChip badge={safetyBadge} />
				</div>
			)}
			<LitActions mode={mode} item={item} unit={unit} />
		</>
	);
}

/**
 * Spotlight, the cover of Home: one series at a time on the koi pond, its cover on the right, the others waiting in the water. Empty, it
 * says how to start.
 *
 * It turns by itself every eight seconds. The pointer or the focus on it holds it, picking one stops it for good, and under reduced motion
 * it never turns.
 *
 * Trap: the card keeps one height whatever it holds, so nothing under it moves when it turns.
 *
 * @example
 * ```tsx
 * <Spotlight mode="anime" items={items} hasSource name="Spotlight" />
 * ```
 */
export default function Spotlight({ mode, items, hasSource, name }: SpotlightProps): ReactNode {
	// State
	const [picked, setPicked] = useState<number>(0);
	const [held, setHeld] = useState<boolean>(false);
	const [chosen, setChosen] = useState<boolean>(false);

	// Hooks
	const { anchorRef, stage } = useSkyStage();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const at = items.length > 0 ? picked % items.length : 0;
	const item = items[at];
	const turning = items.length > 1 && !held && !chosen && !reduced;

	// Effects
	useEffect(() => {
		if (!turning) return;
		const timer = window.setTimeout(() => setPicked(at + 1), TURN_MS);
		return (): void => window.clearTimeout(timer);
	}, [turning, at]);

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: it only holds the turning while someone is on it; nothing here is pressed.
		<div
			onFocus={(): void => setHeld(true)}
			onBlur={(): void => setHeld(false)}
			onPointerEnter={(): void => setHeld(true)}
			onPointerLeave={(): void => setHeld(false)}
		>
			<InkCard
				glyph="家"
				scene="calm"
				koiCount={2}
				koiPalette="auto"
				className="mb-0 max-md:mb-0"
				cardClassName="rounded-(--pic,24px) p-0 in-data-[design=bento]:rounded-[24px]"
				renderSky={renderSky}
				pond={stage === null ? undefined : { top: stage.horizon - 20, height: stage.height - stage.horizon + 20, surface: 20 }}
			>
				<InkTextWash />
				<div className="relative flex min-h-[26rem] flex-col">
					<div className="flex flex-1 items-center justify-between gap-6 px-8 pt-7 @max-xl:px-5">
						<div ref={anchorRef} className="w-full max-w-xl min-w-0">
							<AnimatePresence mode="wait" initial={false}>
								<m.div
									key={item ? itemKey(item) : "empty"}
									initial={reduced ? false : { opacity: 0, x: 14 }}
									animate={{ opacity: 1, x: 0 }}
									exit={reduced ? undefined : { opacity: 0, x: -10 }}
									transition={{ duration: 0.22, ease: "easeOut" }}
								>
									{item ? <Lit mode={mode} item={item} /> : <Welcome mode={mode} hasSource={hasSource} />}
								</m.div>
							</AnimatePresence>
						</div>
						{/* It stands in the water a little, so the card is as tall with it as without. It stays when there is nothing to show, so the last
						    cover can fade; once empty it takes no room, and the sky does not count it. */}
						<div data-sky-aside={item ? "" : undefined} className="relative z-10 -mb-14 shrink-0 self-end empty:hidden @max-xl:hidden">
							<AnimatePresence mode="wait" initial={false}>
								{item && (
									<m.div
										key={itemKey(item)}
										initial={reduced ? false : { opacity: 0, y: 12 }}
										animate={{ opacity: 1, y: 0 }}
										exit={reduced ? undefined : { opacity: 0 }}
										transition={{ duration: 0.28, ease: "easeOut" }}
									>
										<Cover
											dot={5}
											item={item}
											className="aspect-2/3 w-[clamp(9rem,20cqw,14rem)] rounded-(--pic,20px) bg-card shadow-[0_30px_60px_-28px_rgb(0_0_0/0.75)] ring-1 ring-foreground/15"
										/>
									</m.div>
								)}
							</AnimatePresence>
						</div>
					</div>
					<div data-sky-water data-looks className="flex h-22 shrink-0 items-center gap-2.5 px-8 @max-xl:px-5">
						{items.length > 1 &&
							items.map((other, index) => (
								<button
									key={itemKey(other)}
									type="button"
									aria-label={`${name}: ${other.title}`}
									aria-current={index === at}
									onClick={(): void => {
										setPicked(index);
										setChosen(true);
									}}
									className={cn(
										FOCUS_RING,
										"relative h-12 w-18 shrink-0 overflow-hidden rounded-(--pic,14px) transition-[opacity,transform] duration-300",
										index === at
											? "opacity-100 ring-2 ring-primary ring-offset-2 ring-offset-(--ink-surface)"
											: "opacity-65 hover:-translate-y-0.5 hover:opacity-100",
									)}
								>
									<Cover wide item={other} className="size-full" />
									{/* Its own presence: on the first page opened, PageTransition has everything under it skip `initial`, and the bar would start full. */}
									<AnimatePresence>
										{index === at && turning && (
											// How long it stays.
											<m.span
												aria-hidden
												initial={{ scaleX: 0 }}
												animate={{ scaleX: 1 }}
												transition={{ duration: TURN_MS / 1000, ease: "linear" }}
												className="absolute inset-x-0 bottom-0 h-1 origin-left bg-primary"
											/>
										)}
									</AnimatePresence>
								</button>
							))}
					</div>
				</div>
			</InkCard>
		</div>
	);
}
