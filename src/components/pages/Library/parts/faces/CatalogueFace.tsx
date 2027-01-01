import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { countText, factsText, genresText, nextText } from "../../utils/words.ts";
import { drawnProgress } from "../../utils/shelf.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { CSSProperties, ReactNode } from "react";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** A row and a half would look like a mistake: as many as stand in two rows of the narrowest card. */
const STAMPS = 14;

/** The ruled lines under the title, by what is asked for. */
function linesOf(item: LibraryItem, { compact, show, words }: Pick<FaceProps, "compact" | "show"> & { words: IntlState }): Array<string | false | null> {
	const { t, intl } = words;
	const { title, titleNative, studio, score } = item;
	return [
		show.includes("native") && titleNative !== title && titleNative,
		show.includes("facts") && [factsText(item, t), !compact && studio].filter(Boolean).join(" · "),
		show.includes("genres") && genresText(item, t),
		show.includes("score") && score !== null && `${t("library.score.label")}: ${intl.formatNumber(score)}`,
		[show.includes("next") && nextText(item, words), show.includes("count") && countText(item, t)].filter(Boolean).join(" · "),
	].filter(Boolean);
}

/** *Catalogue* 目: the card of a library drawer. Facts on ruled paper, the cover clipped on, and a stamp for each episode. */
export default function CatalogueFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { title, titleRomaji, year, done, totalUnits } = item;
	const finished = drawnProgress(item) === 1;
	const stamped = !compact && show.includes("progress");
	// Around where you are, not from the first one: one that is at 900 would only show stamps.
	const last = totalUnits ?? Number.POSITIVE_INFINITY;
	const from = Math.max(1, Math.min(last - STAMPS + 1, done - 6));
	const stamps = Array.from({ length: Math.min(STAMPS, last) }, (_, index) => from + index);
	const lines = linesOf(item, { compact, show, words });

	// By what is asked for, not by what this one has: the cards of a row are as tall as each other.
	const asked =
		["native", "facts", "genres", "score"].filter((one) => show.some((part) => part === one)).length + Number(show.includes("next") || show.includes("count"));

	return (
		<span
			className="lib-index"
			style={{ "--rows": Math.max(compact ? 2 : 4, asked + (stamped ? 2 : 0)), "--clip": compact ? "58px" : undefined } as CSSProperties}
		>
			<span aria-hidden className="lib-call">
				{year}
				<br />
				{titleRomaji.replace(/\W/g, "").slice(0, 3).toUpperCase()}
			</span>
			<span className="lib-clip">
				<ShelfPicture item={item} className="size-full" />
				<CountFlag item={item} badge={badge} />
			</span>
			<b title={title} className="lib-line">
				{title}
			</b>
			{lines.map((line) => (
				<span key={String(line)} className="lib-line">
					{line}
				</span>
			))}
			{stamped && (
				<span aria-hidden className="lib-stamps">
					{stamps.map((number) => (
						<i key={number} data-done={number <= done} style={{ "--r": `${((number * 47) % 24) - 12}deg` } as CSSProperties}>
							{number}
						</i>
					))}
				</span>
			)}
			{finished && !compact && (
				<span aria-hidden lang="ja" className="lib-fin">
					済
				</span>
			)}
		</span>
	);
}
