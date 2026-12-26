import WidgetCard, { WidgetNothing } from "./WidgetCard.tsx";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { itemKey, itemPath, noteText } from "../utils/words.ts";
import { homeBlockDataOptions } from "@/api/Home/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { DiceFiveIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { EMPTY_ACTION } from "../utils/looks.ts";
import { Link } from "react-router";
import { m } from "motion/react";
import Cover from "./Cover.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

/**
 * One series for when you cannot decide, from what you planned or are in the middle of. *Another one* draws again.
 *
 * Rust shuffles them, and they are asked for once per visit: asked again, the one you are looking at would change under your eyes.
 *
 * @example
 * ```tsx
 * <WidgetPick block={block} />
 * ```
 */
export default function WidgetPick({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { id, mode } = block;

	// State
	const [turn, setTurn] = useState<number>(0);

	// Hooks
	const words = useIntl();
	const { t } = words;
	const { data } = useQuery({ ...homeBlockDataOptions(mode, id), enabled: isTauriRuntime(), staleTime: Number.POSITIVE_INFINITY });

	// Constants
	const pool = data?.items ?? [];
	const item = pool[turn % Math.max(1, pool.length)];

	if (!item) return <WidgetCard block={block}>{data && <WidgetNothing>{t("home.widget.pick.none")}</WidgetNothing>}</WidgetCard>;

	const note = noteText(item.note, mode, words);
	return (
		<WidgetCard block={block} className="justify-between gap-4">
			<m.div
				key={`${itemKey(item)} ${turn}`}
				initial={{ opacity: 0, y: 14 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.35, ease: "easeOut" }}
				className="flex min-w-0 items-start gap-4"
			>
				<Cover
					item={item}
					className="aspect-2/3 w-[clamp(4.5rem,26cqw,7rem)] shrink-0 rounded-(--pic,12px) shadow-[0_12px_24px_-16px_rgb(0_0_0/0.7)] ring-1 ring-foreground/10"
				/>
				<div aria-live="polite" className="min-w-0 pt-0.5">
					{item.native && item.native !== item.title && <p className="mb-1 truncate font-heading text-[12px] text-muted-foreground">{item.native}</p>}
					<Link
						to={itemPath(item)}
						title={item.title}
						className={cn(
							FOCUS_RING,
							"line-clamp-3 rounded-sm font-heading text-[18px] leading-snug font-bold text-balance underline-offset-4 hover:underline",
						)}
					>
						{item.title}
					</Link>
					{note && <p className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">{note}</p>}
				</div>
			</m.div>
			{pool.length > 1 && (
				<button type="button" data-looks onClick={(): void => setTurn((prev) => prev + 1)} className={cn(EMPTY_ACTION, "self-start")}>
					<DiceFiveIcon aria-hidden weight="duotone" className="size-4 text-primary" />
					{t("home.widget.pick.again")}
				</button>
			)}
		</WidgetCard>
	);
}
