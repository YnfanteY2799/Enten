import { homeBlockData, homeBlockDataOptions, type HomeBlock, type HomeBlockItem } from "@/api/Home/index.ts";
import { ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowClockwiseIcon, ArrowRightIcon } from "@phosphor-icons/react";
import CardAction from "@/components/pages/Search/parts/CardAction.tsx";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { isWidget, sectionKind } from "../utils/catalog.ts";
import { relative, sectionTitle } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useVisitStore } from "@/stores/visitStore.ts";
import SectionLoading from "./SectionLoading.tsx";
import HomeSectionTitle from "./HomeSectionTitle.tsx";
import { SECTION_PAPER, useHomeDesign } from "../utils/design.ts";
import SectionItems from "./SectionItems.tsx";
import SectionEmpty from "./SectionEmpty.tsx";
import { useId, type ReactNode } from "react";
import HomeWelcome from "./HomeWelcome.tsx";
import Spotlight from "./Spotlight.tsx";
import { Link } from "react-router";
import Widget from "./Widget.tsx";
import Tonight from "./Tonight.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";

type HomeSectionProps = {
	block: HomeBlock;
	/** Its number on the page (`partOf`). None for one that has no title. */
	part?: number;
	/** Someone is arranging Home: the section shows what it holds and nothing else (no welcome, no buttons). */
	quiet?: boolean;
	/** Its place on the page is not known yet: it stays loading. */
	hold?: boolean;
	/** Shown while it has nothing of its own. Only the builder has these, and says so beside them. */
	example?: ReadonlyArray<HomeBlockItem>;
};

/** The page that holds the rest of a section, where there is one. */
function moreLink({ type, config }: HomeBlock): { to: string; key: string } | null {
	if (type === "source_latest" && config.sourceId) return { to: `/Search?src=${encodeURIComponent(config.sourceId)}`, key: "home.more.search" };
	if (type === "recently_downloaded") return { to: "/Downloads?tab=completed", key: "home.more.downloads" };
	if (type === "play_queue") return { to: "/Library?queue=1", key: "home.more.queue" };
	return null;
}

/**
 * One section of Home, or one widget. The page and the builder's preview both render this one, so what you arrange is what you get.
 *
 * @example
 * ```tsx
 * <HomeSection block={block} />
 * ```
 */
export default function HomeSection(props: HomeSectionProps): ReactNode {
	return isWidget(props.block.type) ? <Widget block={props.block} quiet={props.quiet} /> : <ItemSection {...props} />;
}

/**
 * A section with its live data: its name, its items in the look it asks for, or why there are none.
 *
 * *Continue* also has Tonight (F161) under its row.
 *
 * Each section asks for its own data, so a slow source never holds the others back.
 *
 * @example
 * ```tsx
 * <ItemSection block={block} />
 * ```
 */
function ItemSection({ block, part = 0, quiet = false, hold = false, example }: HomeSectionProps): ReactNode {
	// Props
	const { id, mode, type } = block;

	// Hooks
	const titleId = useId();
	const words = useIntl();
	const { t, intl } = words;
	const client = useQueryClient();
	const design = useHomeDesign();
	const { value: looks } = useSettingsSlice("home");
	const returned = useVisitStore((state) => state.returned);
	const options = homeBlockDataOptions(mode, id);
	const query = useQuery({ ...options, enabled: isTauriRuntime() });
	const { data: sources } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const again = useMutation({
		mutationFn: () => homeBlockData(mode, id, true),
		onSuccess: (fresh) => client.setQueryData(options.queryKey, fresh),
	});

	// Constants
	const { data } = query;
	const own = data?.items ?? [];
	const hasSource = (sources?.length ?? 0) > 0;
	const loading = query.isLoading || hold;
	const name = sectionTitle(block, data?.about, t);
	const { icon, mark } = sectionKind(type);
	const failure = again.error ?? query.error;
	const failed = failure ? ipcMessage(failure, t("home.empty.error")) : data?.error;
	const reason = failure && own.length === 0 ? "error" : (data?.emptyReason ?? "no_items");
	const items = own.length === 0 && reason === "no_items" ? (example ?? own) : own;
	const more = quiet || items.length === 0 ? null : moreLink(block);
	const source = type === "source_latest" && data !== undefined && reason !== "no_source" && reason !== "source_off";
	const evening = type === "continue" && !quiet && looks.tonight;
	const welcome = returned && !quiet && type === "continue" && items.length > 0;

	// Functions
	function retry(): void {
		again.mutate();
	}

	if (type === "hero") {
		return (
			<section aria-label={name} className="@container">
				{loading ? <SectionLoading block={block} name={name} /> : <Spotlight mode={mode} items={items} name={name} hasSource={hasSource} />}
			</section>
		);
	}

	const body = loading ? (
		<SectionLoading block={block} name={name} />
	) : items.length === 0 ? (
		<SectionEmpty key={reason} mode={mode} block={block} reason={reason} error={failed} busy={again.isPending} onRetry={retry} hasSource={hasSource} />
	) : (
		<SectionItems block={block} items={items} name={name} />
	);

	return (
		<section aria-labelledby={titleId} className={cn("flex min-w-0 flex-col", SECTION_PAPER[design])}>
			<HomeSectionTitle
				id={titleId}
				icon={icon}
				mark={mark}
				part={part}
				beside={
					quiet ? null : (
						<div className="flex items-center gap-3 text-[12.5px] text-muted-foreground">
							{source && items.length > 0 && data && <span className="tabular-nums">{t("home.source.asked", { when: relative(data.fetchedAt, intl) })}</span>}
							{source && (
								<CardAction
									icon={ArrowClockwiseIcon}
									label={t(again.isPending ? "home.source.asking" : "home.source.ask")}
									busy={again.isPending}
									onClick={retry}
								/>
							)}
							{more && (
								<Link
									to={more.to}
									className={cn(FOCUS_RING, "inline-flex items-center gap-1.5 rounded-sm font-medium text-foreground underline-offset-4 hover:underline")}
								>
									{t(more.key)}
									<ArrowRightIcon aria-hidden weight="bold" className="size-3" />
								</Link>
							)}
						</div>
					)
				}
			>
				{name}
			</HomeSectionTitle>
			{failed && items.length > 0 && (
				<p role="status" className="text-[13px] text-pretty text-muted-foreground">
					{t("home.stale", { reason: failed })}
				</p>
			)}
			{welcome ? (
				// Beside the cards, or over them where there is no room: under them it is below the fold of a small window.
				// Clipped sideways, or Kaeru hopping in at the edge gives the page a scrollbar.
				<div className="flex flex-col-reverse gap-5 overflow-x-clip xl:flex-row xl:items-end xl:gap-8">
					<div className="@container min-w-0 flex-1">{body}</div>
					<HomeWelcome last={items[0]} />
				</div>
			) : (
				<div className="@container">{body}</div>
			)}
			{evening && <Tonight mode={mode} />}
		</section>
	);
}
