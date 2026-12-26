import useSearchGet from "@/components/pages/Search/utils/useSearchGet.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import { CARDS, CAROUSEL_CARD, COMPACT_PAPER, ROW_PAPER, SERIES_GRID } from "../utils/looks.ts";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { itemKey } from "../utils/words.ts";
import ReleaseCard from "./ReleaseCard.tsx";
import ReleaseLine from "./ReleaseLine.tsx";
import Carousel from "./Carousel.tsx";
import Deck from "./Deck.tsx";
import Timeline from "./Timeline.tsx";
import Feature from "./Feature.tsx";
import { Arrive } from "./Entrance.tsx";

import type { HomeBlockItem, HomeCard, HomeLayout } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

type ReleaseItemsProps = { mode: Mode; name: string; layout: HomeLayout; style: HomeCard; items: ReadonlyArray<HomeBlockItem> };

/**
 * Releases and downloads as tickets, in any layout. *Get* works as in Search: Safety reads the torrent first and asks when it found something.
 *
 * @example
 * ```tsx
 * <ReleaseItems mode="anime" layout="grid" style="info" items={items} name="Latest from Nyaa" />
 * ```
 */
export default function ReleaseItems({ mode, name, layout, style, items }: ReleaseItemsProps): ReactNode {
	// Hooks
	const get = useSearchGet(mode);

	// State
	/** The release picked on a card that has several qualities, by the card. Its title, not its place: a refresh may list another before it. */
	const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});

	// Constants
	const how = style === "tilt" || style === "foil" || style === "season" || style === "stamp" || style === "photo" ? style : null;
	const shape = how ? "poster" : style === "poster" || style === "minimal" ? style : "info";
	const look = shape === "info" ? "card" : shape;

	// Functions
	/** The release behind a card: the one listed, or the quality picked on it. `key` follows it, so each quality has its own *Get*. */
	function chosen(listed: HomeBlockItem): Pick<ComponentProps<typeof ReleaseCard>, "mode" | "item" | "get" | "onVersion"> {
		const card = itemKey(listed);
		const version = listed.versions?.find((one) => one.release.title === picked[card]);
		const item = version ? { ...listed, ...version, sizeBytes: version.release.sizeBytes ?? undefined } : listed;
		const key = itemKey(item);
		const { release } = item;
		return {
			mode,
			item,
			get: release && {
				phase: get.phases[key] ?? "idle",
				error: get.errors[key] ?? null,
				note: get.notes[key] ?? null,
				onGet: () => void get.start(release, key),
			},
			onVersion: (title) => setPicked((prev) => ({ ...prev, [card]: title })),
		};
	}

	function body(): ReactNode {
		switch (layout) {
			case "carousel":
				return (
					<Carousel label={name}>
						{items.map((item, index) => (
							<Arrive key={itemKey(item)} className={cn("min-w-0", CAROUSEL_CARD[shape])}>
								<ReleaseCard {...chosen(item)} look={look} dress={how ? { how, index } : undefined} />
							</Arrive>
						))}
					</Carousel>
				);
			case "list":
				return (
					<ul className={cn(ROW_PAPER, "m-0 list-none")}>
						{items.map((item) => (
							<Arrive key={itemKey(item)} className="min-w-0 border-b border-border/50 last:border-b-0">
								<ReleaseCard {...chosen(item)} look="row" bare={style === "minimal"} />
							</Arrive>
						))}
					</ul>
				);
			case "feature":
				return (
					<Feature items={items} beside={3}>
						{(item, place) => <ReleaseCard {...chosen(item)} look={place === "small" ? "card" : place} />}
					</Feature>
				);
			case "compact":
				return (
					<ul className={COMPACT_PAPER}>
						{items.map((item) => (
							<ReleaseLine key={itemKey(item)} {...chosen(item)} />
						))}
					</ul>
				);
			case "timeline":
				return (
					<Timeline newestFirst items={items}>
						{(item) => <ReleaseCard {...chosen(item)} look="row" className="mx-0" />}
					</Timeline>
				);
			case "deck":
				return <Deck mode={mode} items={items} detail={(item) => <ReleaseCard {...chosen(item)} look="minimal" />} />;
			default:
				return (
					<ul className={cn(shape === "info" ? CARDS.ticket : SERIES_GRID[shape], "m-0 list-none p-0")}>
						{items.map((item, index) => (
							<Arrive key={itemKey(item)} className="min-w-0">
								<ReleaseCard {...chosen(item)} look={look} dress={how ? { how, index } : undefined} />
							</Arrive>
						))}
					</ul>
				);
		}
	}

	return (
		<>
			{body()}
			<GetConfirmDialog pending={get.pending?.torrent ?? null} busy={get.busy} error={get.error} onConfirm={get.confirm} onCancel={get.cancelPending} />
		</>
	);
}
