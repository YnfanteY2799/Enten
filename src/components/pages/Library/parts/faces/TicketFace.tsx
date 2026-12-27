import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { drawnProgress } from "../../utils/shelf.ts";
import { countText, nextText } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";
import CountFlag from "./CountFlag.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Ticket* 券: for the cinema. The dark bars of its code are what you watched, and the stub is the way in to the next one. */
export default function TicketFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { title, next, mode } = item;
	const finished = drawnProgress(item) === 1;
	const kind = next?.kind ?? (mode === "anime" ? "episode" : "chapter");
	const number = String(next?.number ?? item.done + 1);
	const about = show.filter((one) => one === "facts" || one === "genres" || one === "score");
	const where = [show.includes("next") && nextText(item, words), show.includes("count") && countText(item, t)].filter(Boolean).join(" · ");

	return (
		<span className="lib-ticket">
			<span className="relative min-w-0">
				<ShelfPicture wide item={item} className="size-full" />
				<CountFlag item={item} badge={badge} />
			</span>
			<span className="lib-body">
				<b title={title} className={cn(compact ? "line-clamp-1" : "line-clamp-2")}>
					{title}
				</b>
				{show.includes("native") && <NativeTitle item={item} className="text-[#5b5346]" />}
				<CardFacts line item={item} show={about} className="gap-2! text-[12px]! text-[#5b5346]! [--facts:#1b1916]" />
				{show.includes("progress") && <span aria-hidden className="lib-bars" />}
				<span className="block truncate text-[12px] font-medium tabular-nums">{where}</span>
			</span>
			<span className="lib-stub">
				<i lang="ja">{finished ? "済" : "入場券"}</i>
				<strong data-long={number.length > 3}>{finished ? "✓" : number}</strong>
				<span>{finished ? t("library.ticket.seen", { mode }) : t(`library.ticket.${kind}`)}</span>
			</span>
		</span>
	);
}
