import { CODECS, countWords, filterShelf, PICTURES, SEASONS, VOICES, type DrawerKey, type PickKey, type ShelfFilter } from "../../utils/filter.ts";
import { FlowerIcon, LeafIcon, SnowflakeIcon, SunIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import MakerPicks from "./MakerPicks.tsx";
import YearPicks from "./YearPicks.tsx";
import DrawPick from "./DrawPick.tsx";
import AtLeast from "./AtLeast.tsx";
import Chips from "./Chips.tsx";
import Facet from "./Facet.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

export type TrayProps = {
	mode: Mode;
	/** What is on the open tab, whatever is filtered. */
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	/** What categories are called, by their id, in the order of the tabs. */
	names: ReadonlyMap<string, string>;
	/** How many series a choice would leave. */
	left: (key: PickKey, value: string) => number;
	onChange: (next: Partial<ShelfFilter>) => void;
};

const YOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const ANILIST = [50, 55, 60, 65, 70, 75, 80, 85, 90] as const;

/** More books when longer. */
const BOOKS = [
	{ value: "short", count: 1 },
	{ value: "season", count: 2 },
	{ value: "long", count: 4 },
	{ value: "epic", count: 7 },
] as const;

const COVERS = [
	{ value: "fresh", along: 0 },
	{ value: "going", along: 0.45 },
	{ value: "near", along: 0.86 },
	{ value: "done", along: 1 },
	{ value: "cold", along: 0.45, cold: true },
] as const;

const SEASON_ICONS = { WINTER: SnowflakeIcon, SPRING: FlowerIcon, SUMMER: SunIcon, FALL: LeafIcon } as const;

function Books({ count }: { count: number }): ReactNode {
	return (
		<span className="flex items-end gap-[3px]">
			{Array.from({ length: count }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a drawing
				<span key={index} style={{ height: 32 + ((index * 5) % 4) * 4 }} className="block w-2 rounded-[2px] bg-primary" />
			))}
		</span>
	);
}

/** A cover, filled as far as you are. `cold`: left there. */
function Along({ along, cold }: { along: number; cold: boolean }): ReactNode {
	return (
		<span className={cn("relative block h-12 w-8 overflow-hidden rounded-[6px] border-[1.5px] border-foreground/35", cold && "border-dashed")}>
			<span style={{ height: `${along * 100}%` }} className={cn("absolute inset-x-0 bottom-0", cold ? "bg-foreground/25" : "bg-primary")} />
		</span>
	);
}

type PicksOrNoneProps = TrayProps & {
	pick: "tag" | "cat";
	values: ReadonlyArray<string>;
	/** What it says when there are none. */
	none: "library.facet.noTags" | "library.facet.noCats";
};

/** Choices the library may not have any of. */
function PicksOrNone({ pick, values, none, ...props }: PicksOrNoneProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const any = values.length > 0;

	return (
		<Facet title={t(`library.facet.${pick}`)} className="col-span-12">
			{any && <Chips {...props} pick={pick} values={values} />}
			<p className={any ? "mt-3 text-[12.5px] text-muted-foreground" : "text-[13.5px] text-muted-foreground"}>{t(any ? "library.pick.hint" : none)}</p>
		</Facet>
	);
}

/** The years, and for anime the seasons beside them. */
function YearTray(props: TrayProps): ReactNode {
	// Props
	const { mode, items, filter, onChange } = props;

	// Hooks
	const t = useT();

	// Constants
	// With one year there is only a sentence, and the seasons take the room.
	const one = new Set(items.map(({ year }) => year).filter((year) => year !== null)).size < 2;

	return (
		<>
			<Facet title={t("library.facet.year")} className={mode === "manga" ? "col-span-12" : one ? "col-span-4" : "col-span-8 max-xl:col-span-12"}>
				<YearPicks items={items} left={filterShelf(items, filter, "years")} value={filter.years} onChange={(years): void => onChange({ years })} />
			</Facet>
			{mode === "anime" && (
				<Facet title={t("library.facet.season")} className={one ? "col-span-8" : "col-span-4 max-xl:col-span-12"}>
					<DrawPick
						low
						{...props}
						pick="season"
						choices={SEASONS.map((value) => {
							const Icon = SEASON_ICONS[value];
							return { value, drawing: <Icon weight="duotone" className="size-8 self-center text-primary" /> };
						})}
					/>
				</Facet>
			)}
		</>
	);
}

/**
 * What is in an open drawer (D-80).
 *
 * To add a drawer: its keys in `DRAWERS`, its words in `drawerWords`, and what is in it here.
 *
 * @example
 * ```tsx
 * <Tray drawer="genre" mode="anime" items={items} filter={filter} names={names} left={left} onChange={change} />
 * ```
 */
export default function Tray({ drawer, ...props }: TrayProps & { drawer: DrawerKey }): ReactNode {
	// Props
	const { mode, items, filter, names, onChange } = props;

	// Hooks
	const t = useT();

	switch (drawer) {
		case "genre":
			return (
				<Facet title={t("library.facet.genre")} className="col-span-12">
					<Chips {...props} pick="genre" values={countWords(items.flatMap(({ genres }) => genres)).map(({ value }) => value)} />
					<p className="mt-3 text-[12.5px] text-muted-foreground">{t("library.pick.hint")}</p>
				</Facet>
			);
		case "tag":
			return (
				<PicksOrNone {...props} pick="tag" values={countWords(items.flatMap((item) => item.tags)).map(({ value }) => value)} none="library.facet.noTags" />
			);
		case "cat":
			return <PicksOrNone {...props} pick="cat" values={[...names.keys()]} none="library.facet.noCats" />;
		case "year":
			return <YearTray {...props} />;
		case "length":
			return (
				<Facet title={t("library.facet.length")} className="col-span-12">
					<DrawPick
						{...props}
						pick="len"
						choices={BOOKS.map(({ value, count }) => ({ value, hint: t(`library.len.${value}.hint`), drawing: <Books count={count} /> }))}
					/>
				</Facet>
			);
		case "stage":
			return (
				<Facet title={t("library.facet.stage")} className="col-span-12">
					<DrawPick
						{...props}
						pick="far"
						choices={COVERS.map(({ value, along, ...rest }) => ({ value, drawing: <Along along={along} cold={"cold" in rest} /> }))}
					/>
				</Facet>
			);
		case "mine":
			return (
				<>
					<Facet title={t("library.facet.here")} className="col-span-6">
						<Chips {...props} pick="mine" values={["unwatched", "seen", "here", "nothing", "gaps", "shared"]} />
					</Facet>
					<Facet title={t("library.facet.you")} className="col-span-6">
						<Chips {...props} pick="mine" values={["favorite", "airing", "unscored", "untagged"]} />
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
		case "file":
			return (
				<>
					<Facet title={t("library.facet.voice")} className="col-span-5">
						<Chips {...props} pick="mark" values={VOICES} />
					</Facet>
					<Facet title={t("library.facet.picture")} className="col-span-3">
						<Chips {...props} pick="res" values={PICTURES} />
					</Facet>
					<Facet title={t("library.facet.codec")} className="col-span-4">
						<Chips {...props} pick="mark" values={CODECS} />
					</Facet>
					<p className="col-span-12 text-[12.5px] text-muted-foreground">{t("library.facet.fileHint")}</p>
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
