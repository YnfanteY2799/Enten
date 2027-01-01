import { seriesDetailOptions, type LibraryFile, type SeriesDetail, type Unit } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import RuleDialog from "@/components/pages/Following/parts/rule/RuleDialog.tsx";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import useRule from "@/components/pages/Following/utils/useRule.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import SeriesEditor from "@/components/pages/Library/parts/SeriesEditor.tsx";
import BinDialog from "@/components/pages/Library/parts/BinDialog.tsx";
import { useEffect, useRef, useState, type ReactNode, type RefObject, type ComponentProps } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { Link, useNavigate, useParams } from "react-router";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import useSeriesPage, { type SeriesPageModel } from "./utils/useSeriesPage.ts";
import useSideColumn from "./utils/useSideColumn.ts";
import { groupsOf } from "./utils/groups.ts";
import { shareFiles } from "./utils/share.ts";
import useComparison from "./utils/useComparison.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useSeveral, withWaiting } from "@/components/pages/Library/utils/several.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { nextWhen } from "./utils/words.ts";
import { ArrowLeftIcon, CalendarBlankIcon } from "@phosphor-icons/react";
import { useScroll } from "motion/react";

import PartsStrip from "./parts/joining/PartsStrip.tsx";
import UnknownStrip from "./parts/joining/UnknownStrip.tsx";
import MarksDialog from "./parts/marks/MarksDialog.tsx";
import Adaptations from "./parts/bridge/Adaptations.tsx";
import BridgeStrip from "./parts/bridge/BridgeStrip.tsx";
import BridgeDialog from "./parts/bridge/BridgeDialog.tsx";
import PlaceDialog from "./parts/placing/PlaceDialog.tsx";
import PlacedStrip from "./parts/placing/PlacedStrip.tsx";
import SubtitleDialog from "./parts/SubtitleDialog.tsx";
import FileDialog from "./parts/FileDialog.tsx";
import WrongSeriesDialog from "./parts/WrongSeriesDialog.tsx";
import GetMissingDialog from "./parts/GetMissingDialog.tsx";
import CompareDialog from "./parts/CompareDialog.tsx";
import TryNextRow from "./parts/TryNextRow.tsx";
import PreviouslyCard from "./parts/PreviouslyCard.tsx";
import ReleaseOptions from "./parts/ReleaseOptions.tsx";
import PrimaryAction from "./parts/PrimaryAction.tsx";
import RelatedSeries from "./parts/RelatedSeries.tsx";
import WatchOrder from "./parts/story/WatchOrder.tsx";
import SeriesLoading from "./parts/SeriesLoading.tsx";
import ShareDialog from "./parts/ShareDialog.tsx";
import CapturesRow from "./parts/CapturesRow.tsx";
import CreditsRow from "./parts/CreditsRow.tsx";
import FactsStrip from "./parts/FactsStrip.tsx";
import CategoriesButton from "./parts/CategoriesButton.tsx";
import StatusMenu from "./parts/StatusMenu.tsx";
import AnimeHero from "./parts/AnimeHero.tsx";
import MangaHero from "./parts/MangaHero.tsx";
import { CountdownBody } from "./parts/Countdown.tsx";
import StickyBar from "./parts/StickyBar.tsx";
import FollowButton from "./parts/FollowButton.tsx";
import RuleCard from "./parts/RuleCard.tsx";
import DetailCard from "./parts/DetailCard.tsx";
import SeriesColumns from "./parts/SeriesColumns.tsx";
import ProgressDialog from "./parts/ProgressDialog.tsx";
import FoldCard from "./parts/FoldCard.tsx";
import NoteCard from "./parts/NoteCard.tsx";
import HeroMenu from "./parts/HeroMenu.tsx";
import Synopsis from "./parts/Synopsis.tsx";
import UnitTabs from "./parts/UnitTabs.tsx";
import HeroArt from "./parts/HeroArt.tsx";
import ShareButton from "./parts/ShareButton.tsx";

import type { IntlState } from "@/utils/i18n/types.ts";

const PILL_LINK = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card/80 px-4 text-[14px] font-semibold transition-colors hover:bg-foreground/8",
);

/** The missing ones the address asks for: by their ids, or all that were left out. */
function wantedUnits(asked: string, { gaps, detail }: SeriesPageModel): ReadonlyArray<Unit> {
	const wanted = new Set(asked.split(","));
	return wanted.has("gaps") ? gaps : detail.units.filter(({ id }) => wanted.has(String(id))).sort((a, b) => a.number - b.number);
}

type CardFacts = {
	page: SeriesPageModel;
	/** The next one has a date. */
	soon: boolean;
	/** It is followed. */
	ruled: boolean;
};

/** What is in the column at the side. */
function cardsOf({ page, soon, ruled }: CardFacts, t: IntlState["t"]): ComponentProps<typeof SeriesColumns>["cards"] {
	return [
		...(soon ? [{ id: "next" as const, name: t("series.next.label", { mode: page.detail.mode }) }] : []),
		...(ruled ? [{ id: "rule" as const, name: t("rules.card") }] : []),
		{ id: "releases", name: t("series.releases") },
		...(page.item ? [{ id: "note" as const, name: t("library.note.title") }] : []),
		{ id: "details", name: t("series.info") },
	];
}

/** The page once the series is known. */
function SeriesView({ detail }: { detail: SeriesDetail }): ReactNode {
	// Refs
	const [mainRef] = useState<RefObject<HTMLElement | null>>(() => ({ current: document.getElementById("enten-main") }));

	// State
	/** The file *Share* opens with. */
	const [sharing, setSharing] = useState<number | null>(null);
	const [getting, setGetting] = useState<boolean>(false);
	const [moving, setMoving] = useState<boolean>(false);
	/** *Edit progress* is open. */
	const [tracking, setTracking] = useState<boolean>(false);
	/** The dialog of the rule is open. */
	const [ruling, setRuling] = useState<boolean>(false);

	// Hooks
	const words = useIntl();
	const side = useSideColumn();
	const page = useSeriesPage(detail, () => side.reveal("releases"));
	const { scrollY } = useScroll({ container: mainRef });
	const [params, patchParams] = useUrlParams();
	const comparison = useComparison(page);
	const follow = useRule(detail.mode, detail.series.seriesId ?? 0, detail.series.title);

	// Constants
	const { t } = words;
	const { series, mode, previously, related, extras, units } = detail;
	const { nextAiring } = series;
	const inStory = new Set(detail.story.map((part) => seriesKey(part.series)));
	const { get } = page;
	const soon = mode === "manga" ? nextAiring : null;
	const files = [...new Map([...units.flatMap((unit) => (unit.file ? [unit.file] : [])), ...extras].map((file) => [file.id, file])).values()];
	const shared = shareFiles(detail, t);
	const shares = detail.inLibrary?.shares ?? [];
	const Hero = mode === "anime" ? AnimeHero : MangaHero;
	// The Library sends here for files that are gone (F60), and for numbers left out in the middle (D-93).
	const asked = params.get("get");
	const only = asked === null ? null : wantedUnits(asked, page);

	// Functions
	function closeGetting(): void {
		setGetting(false);
		if (asked !== null) patchParams({ get: null });
	}

	function onShare({ id }: LibraryFile): void {
		setSharing(id);
	}

	return (
		<>
			<HeroArt series={series} scrollY={scrollY} soft={mode === "manga"} />
			<StickyBar page={page} scrollY={scrollY} onEdit={(): void => setTracking(true)}>
				<HeroMenu compact page={page} onWrongSeries={(): void => setMoving(true)} />
			</StickyBar>
			<PageShell.Item className="relative">
				<Hero
					page={page}
					actions={
						<>
							<PrimaryAction page={page} />
							<StatusMenu page={page} />
							<FollowButton follow={follow} onOpen={(): void => setRuling(true)} />
							<CategoriesButton page={page} />
							<ShareButton page={page} files={shared} shares={shares} onShare={onShare} />
							<HeroMenu page={page} onWrongSeries={(): void => setMoving(true)} />
						</>
					}
				/>
			</PageShell.Item>
			<SeriesColumns
				side={side}
				cards={cardsOf({ page, soon: soon !== null, ruled: Boolean(follow.rule) }, t)}
				aside={
					<>
						{soon && (
							<FoldCard id="next" side={side} icon={CalendarBlankIcon} title={t("series.next.label", { mode })} summary={nextWhen(soon, words)}>
								<CountdownBody mode={mode} next={soon} />
							</FoldCard>
						)}
						<RuleCard page={page} side={side} follow={follow} onEdit={(): void => setRuling(true)} />
						<ReleaseOptions page={page} side={side} onShare={onShare} />
						<NoteCard page={page} side={side} />
						<DetailCard page={page} side={side} onGetMissing={(): void => setGetting(true)} />
					</>
				}
			>
				{previously && <PreviouslyCard detail={detail} previously={previously} />}
				<UnknownStrip page={page} />
				<PartsStrip page={page} />
				<BridgeStrip page={page} />
				<PlacedStrip page={page} />
				<FactsStrip page={page} onEdit={(): void => setTracking(true)} onGetMissing={(): void => setGetting(true)} />
				<Synopsis page={page} />
				<UnitTabs page={page} onShare={onShare} />
				<CapturesRow detail={detail} />
				<CreditsRow detail={detail} />
			</SeriesColumns>
			<PageShell.Item className="relative mt-14 flex flex-col gap-12 empty:hidden">
				<WatchOrder page={page} />
				<RelatedSeries mode={mode} items={related.filter((one) => !inStory.has(seriesKey(one.series)))} />
				<TryNextRow detail={detail} />
				<Adaptations page={page} />
			</PageShell.Item>
			<GetConfirmDialog
				busy={get.busy}
				error={get.error}
				pending={get.pending?.torrent ?? null}
				onCancel={get.cancelPending}
				onConfirm={(): void => void get.confirm()}
			/>
			<GetMissingDialog page={page} only={only} open={getting || (only?.length ?? 0) > 0} onClose={closeGetting} />
			<CompareDialog page={page} comparison={comparison} />
			<ProgressDialog page={page} open={tracking} onClose={(): void => setTracking(false)} />
			<RuleDialog
				mode={mode}
				open={ruling}
				follow={follow}
				name={series.title}
				joins={page.item === null}
				groups={groupsOf(page)}
				missing={page.missing.map(({ number }) => number)}
				seriesId={series.seriesId ?? 0}
				onClose={(): void => setRuling(false)}
				next={nextAiring ? { kind: detail.counted, number: nextAiring.unit } : null}
				onGetMissing={(): void => {
					setRuling(false);
					setGetting(true);
				}}
			/>
			<PlaceDialog page={page} />
			<MarksDialog page={page} />
			<BridgeDialog page={page} />
			<SubtitleDialog page={page} />
			<FileDialog page={page} />
			<WrongSeriesDialog detail={detail} files={files} open={moving} onClose={(): void => setMoving(false)} />
			<ShareDialog seriesId={series.seriesId ?? 0} name={series.title} files={shared} shares={shares} first={sharing} onClose={(): void => setSharing(null)} />
			<SeriesEditor item={page.editing ? page.item : null} edits={page.edits} onClose={page.closeEditor} />
			<BinDialog item={page.binning} onClose={page.closeBin} onBin={(item): void => void page.bin(item)} />
		</>
	);
}

/**
 * One series (`/Series/:id`, SPEC-technical §3.4): its key art, where you are, every episode, chapter and volume with where it stands, and
 * the releases of the one you pick. Anime and manga have their own top and their own list.
 *
 * Trap: a series belongs to one mode. Opening one of the other mode (an adaptation, an old link) switches the app over; switching mode
 * while a series is open leaves it for that mode's library.
 *
 * @example
 * ```tsx
 * <Route path="/Series/:id" element={<SeriesPage />} />
 * ```
 */
export default function SeriesPage(): ReactNode {
	// Refs
	const alignedRef = useRef<boolean>(false);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { id: rawId } = useParams();
	const { mode, setMode } = useLayout();
	const id = Number(rawId);
	const known = Number.isInteger(id) && id > 0;
	const { data, error, isPending } = useQuery({ ...seriesDetailOptions(mode, id), enabled: known && isTauriRuntime(), placeholderData: keepPreviousData });
	const waiting = useSeveral((state) => state.waiting);
	useAmbientFocus(known ? String(id) : null, "hero");

	// Constants
	const own = data?.mode;

	// Effects
	useEffect(() => {
		if (!own) return;
		if (own === mode) alignedRef.current = true;
		else if (alignedRef.current) void navigate("/Library", { replace: true });
		else setMode(own);
	}, [own, mode, setMode, navigate]);

	// Functions
	function goBack(): void {
		// The first entry of the window has nothing behind it.
		if (window.history.state?.idx > 0) void navigate(-1);
		else void navigate("/Library");
	}

	function renderBody(): ReactNode {
		if (data) return <SeriesView detail={withWaiting(data, waiting)} />;
		if (known && isPending) return <SeriesLoading />;
		const gone = !known || ipcCode(error) === "not_found";
		return (
			<KaomojiEmpty
				kind="series-gone"
				className="pt-28"
				faces={["(・・ )?", "ʅ(°‿°)ʃ", "(⊙_⊙)"]}
				line={t(gone ? "series.gone" : "series.error")}
				hint={gone ? t("series.gone.hint") : ipcMessage(error, t("undo.failed"))}
				action={
					<Link to="/Library" className={PILL_LINK}>
						{t("series.gone.library")}
					</Link>
				}
			/>
		);
	}

	return (
		<PageShell className="relative min-h-dvh">
			<div className="absolute top-6 z-20 max-md:top-3">
				<button type="button" onClick={goBack} className={PILL_LINK}>
					<ArrowLeftIcon aria-hidden weight="bold" className="size-4" />
					{t("series.back")}
				</button>
			</div>
			{renderBody()}
		</PageShell>
	);
}
