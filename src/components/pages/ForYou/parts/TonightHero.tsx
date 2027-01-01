import { BookOpenIcon, BookmarkSimpleIcon, CheckIcon, PlayIcon, PlusIcon, SpinnerGapIcon, XIcon } from "@phosphor-icons/react";
import { PILL, PRIMARY } from "@/components/pages/Series/parts/card.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { reasonText } from "../utils/words.ts";
import useStart from "../utils/useStart.ts";
import { useState, type ReactNode } from "react";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { PickActions } from "../utils/types.ts";
import type { Pick } from "@/api/ForYou/index.ts";

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;
const CHIP = cn(SMALL_TEXT_WASH, "rounded-full border border-border/70 px-3 py-1 text-[13px] text-foreground/80 before:inset-0 before:rounded-full");

/** The wide picture of the series, running out into the pond. */
function KeyArt({ src }: { src: string }): ReactNode {
	// State
	const [broken, setBroken] = useState<string | null>(null);

	if (broken === src) return null;
	return (
		<img
			src={src}
			alt=""
			decoding="async"
			draggable={false}
			referrerPolicy="no-referrer"
			onError={(): void => setBroken(src)}
			className="pointer-events-none absolute inset-y-0 right-0 z-[-6] h-full w-[62%] mask-[linear-gradient(to_right,transparent,black_55%)] object-cover object-[50%_25%] @max-[50rem]:hidden"
		/>
	);
}

/**
 * Tonight's pick: one series, the reason in a sentence, what else speaks for it, and what can be done with it.
 *
 * Trap: one height whatever it is, so the shelves under it stay where they are when the pick is not for the user and another one comes.
 *
 * @example
 * ```tsx
 * <TonightHero pick={page.tonight} actions={actions} />
 * ```
 */
export default function TonightHero({ pick, actions }: { pick: Pick; actions: PickActions }): ReactNode {
	const { series, status, reason, more, start } = pick;
	const { mode, open, opening, plan, planning, dismiss } = actions;

	// Hooks
	const words = useIntl();
	const begin = useStart(mode);
	const { anchorRef, stage } = useSkyStage();
	const starting = usePlayerStore((state) => state.starting);

	// Constants
	const { t } = words;
	const key = seriesKey(series);
	const wait = start !== null && starting === start.fileId;
	const isPlanned = status === "planning";

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	function renderStart(): ReactNode {
		if (start === null) {
			return (
				<button type="button" aria-busy={opening === key} onClick={(): void => open(series)} className={cn(FOCUS_RING, PRIMARY, "aria-busy:opacity-70")}>
					<BookmarkSimpleIcon aria-hidden weight="fill" className="size-4.5" />
					{t("foryou.see")}
				</button>
			);
		}
		const Glyph = wait ? SpinnerGapIcon : mode === "manga" ? BookOpenIcon : PlayIcon;
		return (
			<button type="button" aria-disabled={wait} onClick={(): void => begin(pick, start)} className={cn(FOCUS_RING, PRIMARY)}>
				<Glyph aria-hidden weight={wait ? "bold" : "fill"} className={cn("size-4.5", wait && "motion-safe:animate-spin")} />
				{t(mode === "manga" ? "reader.read" : "player.watch", { unit: unitName(start, t) })}
			</button>
		);
	}

	return (
		<InkCard
			glyph="薦"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			className="mb-0 max-md:mb-0"
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			{series.banner && <KeyArt src={series.banner} />}
			<InkTextWash />
			<section
				data-foryou-hero
				aria-label={t("foryou.tonight")}
				className="relative flex gap-8 px-6 py-6 max-md:px-4 @max-[50rem]:flex-col-reverse @max-[50rem]:gap-4"
			>
				<div ref={anchorRef} className="flex h-84 w-full max-w-[36rem] min-w-0 flex-col justify-center @max-[50rem]:h-auto @max-[50rem]:min-h-72">
					<InkHeroCopy
						titleAs="h2"
						descriptionOnMobile
						eyebrow={t("foryou.tonight.eyebrow")}
						title={
							<button
								type="button"
								title={series.title}
								onClick={(): void => open(series)}
								className={cn(FOCUS_RING, "-mb-[0.15em] line-clamp-2 cursor-pointer rounded-md pb-[0.15em] text-left underline-offset-4 hover:underline")}
							>
								{series.title}
							</button>
						}
					>
						<span data-reason={reason.kind} className="line-clamp-2 text-pretty text-foreground/85">
							{reasonText(reason, "whole", mode, words)}
						</span>
					</InkHeroCopy>
					{more.length > 0 && (
						<ul
							aria-label={t("foryou.tonight.more")}
							className="m-0 mt-4 flex max-h-17 list-none flex-wrap gap-1.5 overflow-hidden p-0 @max-[50rem]:max-h-none"
						>
							{more.map((one) => (
								<li key={one.kind} className={CHIP}>
									{reasonText(one, "card", mode, words)}
								</li>
							))}
						</ul>
					)}
					<div className="mt-5 flex flex-wrap items-center gap-2">
						{renderStart()}
						{isPlanned ? (
							<span className={cn(PILL, "pointer-events-none bg-card/90")}>
								<CheckIcon aria-hidden weight="bold" className="size-4 text-primary" />
								{t("foryou.planned")}
							</span>
						) : (
							<button type="button" aria-disabled={planning === key} onClick={(): void => plan(pick)} className={cn(FOCUS_RING, PILL, "bg-card/90")}>
								{planning === key ? (
									<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
								) : (
									<PlusIcon aria-hidden weight="bold" className="size-4" />
								)}
								{t("foryou.plan", { mode })}
							</button>
						)}
						<button type="button" onClick={(): void => dismiss(pick)} className={cn(FOCUS_RING, PILL, "bg-card/90")}>
							<XIcon aria-hidden weight="bold" className="size-4" />
							{t("foryou.notForMe")}
						</button>
					</div>
				</div>
				<div data-sky-aside className="ml-auto flex shrink-0 items-end @max-[50rem]:ml-0">
					<ShelfPicture
						item={series}
						className="h-58 w-39 rotate-3 rounded-[20px] shadow-[0_24px_48px_-20px_rgb(0_0_0/0.7)] ring-1 ring-foreground/15 @max-[50rem]:h-42 @max-[50rem]:w-28"
					/>
				</div>
			</section>
		</InkCard>
	);
}
