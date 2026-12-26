import { countText, factsText, nextText, waitingText } from "../../utils/words.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { StarIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Info-rich*: the cover, and beside it what it is, your score, what is next and how far you are. */
export default function InfoFace({ item, compact }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	// Constants
	const { waiting, mode, score, genres, title } = item;

	return (
		<span className="flex h-full w-full gap-3.5 rounded-[18px] border border-border/70 bg-card/80 p-2.5 transition-colors group-hover/shelf:border-foreground/25">
			<ShelfPicture item={item} className={cn("aspect-2/3 shrink-0 self-start rounded-[11px] ring-1 ring-foreground/10", compact ? "w-14" : "w-23")} />
			<span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1 pr-1">
				<span title={title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
					{title}
				</span>
				<span className="truncate text-[12.5px] text-muted-foreground">{factsText(item, t)}</span>
				{!compact && (score !== null || genres.length > 0) && (
					<span className="flex min-w-0 items-center gap-1 text-[12.5px] text-muted-foreground">
						{score !== null && (
							<span className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground tabular-nums">
								<StarIcon aria-hidden weight="fill" className="size-3 text-amber-500" />
								<span className="sr-only">{t("library.score.label")}</span>
								{intl.formatNumber(score)}
								{genres.length > 0 && <span aria-hidden>·</span>}
							</span>
						)}
						<span className="truncate">
							{genres
								.slice(0, 2)
								.map((genre) => genreName(genre, t))
								.join(", ")}
						</span>
					</span>
				)}
				<span className="mt-auto truncate pt-1.5 text-[12.5px] font-medium text-foreground tabular-nums">{nextText(item, words)}</span>
				<ShelfProgress item={item} className="mt-1 h-1 rounded-full bg-foreground/12" />
				<span className="mt-1 truncate text-[12px] text-muted-foreground tabular-nums">
					{[countText(item, t), waiting > 0 && waitingText(waiting, mode, t)].filter(Boolean).join(" · ")}
				</span>
			</span>
		</span>
	);
}
