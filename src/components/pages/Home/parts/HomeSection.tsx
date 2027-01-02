import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { isWidget, sectionKind } from "../utils/catalog.ts";
import { sectionTitle } from "../utils/words.ts";
import { useVisitStore } from "@/stores/visitStore.ts";
import SectionLoading from "./SectionLoading.tsx";
import HomeSectionTitle from "./HomeSectionTitle.tsx";
import { SECTION_PAPER, useHomeDesign } from "../utils/design.ts";
import SectionItems from "./SectionItems.tsx";
import SectionEmpty from "./SectionEmpty.tsx";
import { useId, type ReactNode } from "react";
import HomeWelcome from "./HomeWelcome.tsx";
import Spotlight from "./Spotlight.tsx";
import Widget from "./Widget.tsx";
import Tonight from "./Tonight.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSectionItems from "../utils/useSectionItems.ts";
import SectionBeside from "./SectionBeside.tsx";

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

type SectionBodyProps = { block: HomeBlock; answer: ReturnType<typeof useSectionItems>; name: string; loading: boolean };

function SectionBody({ block, answer, name, loading }: SectionBodyProps): ReactNode {
	// Constants
	const { items, reason } = answer;

	if (loading) return <SectionLoading block={block} name={name} />;
	if (items.length > 0) return <SectionItems block={block} items={items} name={name} />;
	return (
		<SectionEmpty
			key={reason}
			mode={block.mode}
			block={block}
			reason={reason}
			error={answer.failed}
			busy={answer.isAsking}
			onRetry={answer.retry}
			hasSource={answer.hasSource}
		/>
	);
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
	const { mode, type } = block;

	// Hooks
	const titleId = useId();
	const t = useT();
	const design = useHomeDesign();
	const { value: looks } = useSettingsSlice("home");
	const returned = useVisitStore((state) => state.returned);
	const answer = useSectionItems(block, example);

	// Constants
	const { items, reason, failed } = answer;
	const loading = answer.isLoading || hold;
	const name = sectionTitle(block, answer.data?.about, t);
	const { icon, mark } = sectionKind(type);
	const evening = type === "continue" && !quiet && looks.tonight;
	const welcome = returned && !quiet && type === "continue" && items.length > 0;

	if (type === "hero") {
		return (
			<section aria-label={name} className="@container">
				{loading ? <SectionLoading block={block} name={name} /> : <Spotlight mode={mode} items={items} name={name} hasSource={answer.hasSource} />}
			</section>
		);
	}

	const body = <SectionBody block={block} answer={answer} name={name} loading={loading} />;

	return (
		<section aria-labelledby={titleId} className={cn("flex min-w-0 flex-col", SECTION_PAPER[design])}>
			<HomeSectionTitle
				id={titleId}
				icon={icon}
				mark={mark}
				part={part}
				beside={!quiet && <SectionBeside block={block} data={answer.data} items={items} reason={reason} isAsking={answer.isAsking} retry={answer.retry} />}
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
				// Clipped sideways, or Kaeru hopping in at the edge gives the page a scrollbar. Padded and pulled back out, or it cuts the focus ring of the first card.
				<div className="-mx-1.5 flex flex-col-reverse gap-5 overflow-x-clip px-1.5 xl:flex-row xl:items-end xl:gap-8">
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
