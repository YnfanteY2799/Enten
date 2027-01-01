import { saveSliceNow } from "@/stores/settingsStore.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { ShieldCheckIcon } from "@phosphor-icons/react";
import { genreName } from "@/utils/i18n/genre.ts";
import { cn } from "@/utils/functions/helpers.ts";
import useForYou from "./utils/useForYou.ts";

import MoodShelves from "./parts/MoodShelves.tsx";
import TonightHero from "./parts/TonightHero.tsx";
import ShelfTitle from "./parts/ShelfTitle.tsx";
import MakerRows from "./parts/MakerRows.tsx";
import AgainGrid from "./parts/AgainGrid.tsx";
import PickShelf from "./parts/PickShelf.tsx";
import PlanRail from "./parts/PlanRail.tsx";
import HowMade from "./parts/HowMade.tsx";
import TooFew from "./parts/TooFew.tsx";

import type { PickActions } from "./utils/types.ts";
import type { ForYou } from "@/api/ForYou/index.ts";
import type { ReactNode } from "react";

/**
 * For you (F57): one pick for tonight and a few quiet shelves, each card with the reason it is there. Worked out on this computer.
 * Contract: `docs/reference/trackers-rules.md` §15.
 *
 * Trap: reasons are sentences and never scores. The weights are only in *How picks are made*.
 *
 * @example
 * ```tsx
 * <Route path="/Foryou" element={<ForYouPage />} />
 * ```
 */
export default function ForYouPage(): ReactNode {
	// Hooks
	const { t } = useIntl();
	const { mode } = useLayout();
	const { open, opening } = useOpenSeries();
	const { page, error, busy, retry, restore, refresh, ...cards } = useForYou(mode);
	useAmbientFocus(null, "calm");

	// Constants
	const actions: PickActions = { ...cards, mode, opening, open: (series) => void open(series, mode) };
	const isEnough = page !== undefined && page.finished >= page.needed;

	// Functions
	function renderShelves({ tonight, because, moods, makers, again }: ForYou): ReactNode {
		return (
			<>
				{tonight ? (
					<TonightHero pick={tonight} actions={actions} />
				) : (
					<KaomojiEmpty kind="foryou-none" faces={["( ˘ω˘ )", "(・・ )?", "(´・ω・`)"]} line={t("foryou.none")} hint={t("foryou.none.hint", { mode })} />
				)}
				{because.map(({ series, picks }, index) => {
					const id = `foryou-because-${String(index)}`;
					const about = series.genres.slice(0, 2).map((genre) => genreName(genre, t));
					return (
						<section key={seriesKey(series)} data-because aria-labelledby={id}>
							<ShelfTitle id={id} mark="縁" aside={about.join(" · ")}>
								{t("foryou.because")} <InkAccent>{series.title}</InkAccent>
							</ShelfTitle>
							<PickShelf beside picks={picks} actions={actions} labelledBy={id} />
						</section>
					);
				})}
				<MoodShelves moods={moods} actions={actions} />
				{makers.length + again.length > 0 && (
					<div className={cn("grid gap-x-12 gap-y-10", makers.length > 0 && again.length > 0 && "xl:grid-cols-2")}>
						{makers.length > 0 && <MakerRows makers={makers} actions={actions} />}
						{again.length > 0 && <AgainGrid picks={again} actions={actions} />}
					</div>
				)}
			</>
		);
	}

	return (
		<PageShell data-page="foryou">
			<PageShell.Item>
				<PageHeader mark="推薦" title={t("nav.foryou")} eyebrow={t("foryou.eyebrow", { mode })} className="pb-3" />
				<p className="flex max-w-[80ch] gap-2 pb-6 text-[13.5px] text-pretty text-muted-foreground">
					<ShieldCheckIcon aria-hidden weight="duotone" className="mt-0.5 size-4 shrink-0 text-primary" />
					{t("foryou.private")}
				</p>
			</PageShell.Item>
			<PageShell.Item key={mode} className="flex flex-col gap-10">
				{error && !page && (
					<div className="flex flex-wrap items-center gap-3">
						<FormError>{error}</FormError>
						<Button type="button" variant="outline" disabled={busy} onClick={retry} className="h-8 rounded-full px-4 text-[13px]">
							{t("following.retry")}
						</Button>
					</div>
				)}
				{!page && !error && <div aria-hidden className="h-96 rounded-3xl bg-foreground/4" />}
				{page && !page.on && (
					<KaomojiEmpty
						kind="foryou-off"
						faces={["(－ω－) zzZ", "( ˘ω˘ )", "(-_-) zzz"]}
						line={t("foryou.off")}
						hint={t("foryou.off.hint")}
						action={
							<Button
								type="button"
								onClick={(): void => void saveSliceNow("recommendations", { enabled: true }).then(refresh)}
								className="h-10 rounded-full px-5 text-[14px]"
							>
								{t("foryou.off.on")}
							</Button>
						}
					/>
				)}
				{page?.on && (
					<>
						{isEnough ? renderShelves(page) : <TooFew mode={mode} finished={page.finished} needed={page.needed} />}
						{page.plan.length > 0 && <PlanRail picks={page.plan} actions={actions} />}
						<HowMade mode={mode} page={page} restore={restore} refresh={refresh} />
					</>
				)}
			</PageShell.Item>
		</PageShell>
	);
}
