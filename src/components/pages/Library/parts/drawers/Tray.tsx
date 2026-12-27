import { countWords, filterShelf, SEASONS, yearsOf, type DrawerKey, type PickKey, type ShelfFilter } from "../../utils/filter.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import MakerPicks from "./MakerPicks.tsx";
import YearChart from "./YearChart.tsx";
import DrawPick from "./DrawPick.tsx";
import AtLeast from "./AtLeast.tsx";
import Chips from "./Chips.tsx";
import Facet from "./Facet.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { CSSProperties, ReactNode } from "react";

export type TrayProps = {
	mode: Mode;
	/** What is on the open tab, whatever is filtered. */
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	/** How many series a choice would leave. */
	left: (key: PickKey, value: string) => number;
	onChange: (next: Partial<ShelfFilter>) => void;
};

const YOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const ANILIST = [50, 55, 60, 65, 70, 75, 80, 85, 90] as const;

/** Thicker when longer, as on the shelf. */
const BOOKS = [
	{ value: "short", count: 5, width: 7 },
	{ value: "season", count: 4, width: 12 },
	{ value: "long", count: 3, width: 20 },
	{ value: "epic", count: 2, width: 34 },
] as const;

const GLASSES = [
	{ value: "fresh", along: 0, mark: "" },
	{ value: "going", along: 0.45, mark: "" },
	{ value: "near", along: 0.86, mark: "" },
	{ value: "done", along: 1, mark: "済" },
	{ value: "cold", along: 0.45, mark: "…" },
] as const;

function Books({ count, width }: { count: number; width: number }): ReactNode {
	return (
		<span className="lib-books lib-floor relative flex items-end gap-0.5 border-t-0! border-b-2 border-foreground/45 px-2 after:hidden">
			{Array.from({ length: count }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a drawing
				<q key={index} style={{ width, height: 56 + ((index * 7) % 4) * 5 }} />
			))}
		</span>
	);
}

function Glass({ along, mark }: { along: number; mark: string }): ReactNode {
	return (
		<span className="lib-glass" style={{ "--l": `${(1 - along) * 100}%` } as CSSProperties}>
			<span className="lib-dither absolute inset-0 -z-10" />
			<span
				lang="ja"
				className="relative z-10 font-heading text-[22px] font-bold text-foreground [text-shadow:0_0_5px_var(--background),0_0_3px_var(--background)]"
			>
				{mark}
			</span>
		</span>
	);
}

/**
 * What is in an open drawer (D-80).
 *
 * To add a drawer: its keys in `DRAWERS`, its words in `drawerWords`, and what is in it here.
 *
 * @example
 * ```tsx
 * <Tray drawer="genre" mode="anime" items={items} filter={filter} left={left} onChange={change} />
 * ```
 */
export default function Tray({ drawer, ...props }: TrayProps & { drawer: DrawerKey }): ReactNode {
	// Props
	const { mode, items, filter, onChange } = props;

	// Hooks
	const t = useT();

	switch (drawer) {
		case "genre": {
			const tags = countWords(items.flatMap((item) => item.tags)).map(({ value }) => value);
			return (
				<>
					<Facet title={t("library.facet.genre")} className="col-span-8">
						<Chips {...props} pick="genre" values={countWords(items.flatMap(({ genres }) => genres)).map(({ value }) => value)} />
					</Facet>
					<Facet title={t("library.facet.tag")} className="col-span-4">
						{tags.length > 0 ? (
							<Chips {...props} pick="tag" values={tags} />
						) : (
							<p className="text-[13.5px] text-muted-foreground">{t("library.facet.noTags")}</p>
						)}
						<p className="mt-3 text-[12.5px] text-muted-foreground">{t("library.pick.hint")}</p>
					</Facet>
				</>
			);
		}
		case "year": {
			const span = yearsOf(items);
			const years = filterShelf(items, filter, "years")
				.map(({ year }) => year)
				.filter((year) => year !== null);
			return (
				<>
					<Facet title={t("library.facet.year")} className={mode === "anime" ? "col-span-8" : "col-span-12"}>
						{span ? (
							<YearChart span={span} years={years} value={filter.years} onChange={(next): void => onChange({ years: next })} />
						) : (
							<p className="text-[13.5px] text-muted-foreground">{t("library.facet.noYears")}</p>
						)}
					</Facet>
					{mode === "anime" && (
						<Facet title={t("library.facet.season")} className="col-span-4">
							<Chips {...props} pick="season" values={SEASONS} />
						</Facet>
					)}
				</>
			);
		}
		case "length":
			return (
				<Facet title={t("library.facet.length")} className="col-span-12">
					<DrawPick
						{...props}
						pick="len"
						choices={BOOKS.map(({ value, count, width }) => ({ value, hint: t(`library.len.${value}.hint`), drawing: <Books count={count} width={width} /> }))}
					/>
				</Facet>
			);
		case "stage":
			return (
				<Facet title={t("library.facet.stage", { mode })} className="col-span-12">
					<DrawPick {...props} pick="far" choices={GLASSES.map(({ value, along, mark }) => ({ value, drawing: <Glass along={along} mark={mark} /> }))} />
				</Facet>
			);
		case "mine":
			return (
				<>
					<Facet title={t("library.facet.here")} className="col-span-6">
						<Chips {...props} pick="mine" values={["unwatched", "here", "nothing"]} />
					</Facet>
					<Facet title={t("library.facet.you")} className="col-span-6">
						<Chips {...props} pick="mine" values={["favorite", "unscored", "airing"]} />
					</Facet>
				</>
			);
		case "maker":
			return (
				<>
					<Facet title={t("library.facet.format")} className="col-span-4">
						<Chips
							{...props}
							pick="format"
							values={countWords(items.map(({ format }) => format).filter((format) => format !== null)).map(({ value }) => value)}
						/>
					</Facet>
					<Facet title={t("library.facet.maker", { mode })} className="col-span-8">
						<MakerPicks {...props} />
					</Facet>
				</>
			);
		case "score":
			return (
				<>
					<Facet title={t("library.facet.yours")} className="col-span-6">
						<AtLeast
							steps={YOURS}
							value={filter.yours}
							onChange={(yours): void => onChange({ yours })}
							scores={filterShelf(items, filter, "yours")
								.map(({ score }) => score)
								.filter((score) => score !== null)}
						/>
					</Facet>
					<Facet title={t("library.facet.score")} className="col-span-6">
						<AtLeast
							steps={ANILIST}
							value={filter.score}
							onChange={(score): void => onChange({ score })}
							scores={filterShelf(items, filter, "score")
								.map(({ averageScore }) => averageScore)
								.filter((score) => score !== null)}
						/>
					</Facet>
				</>
			);
	}
}
