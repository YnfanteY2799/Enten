import { cn } from "@/utils/functions/helpers.ts";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type SectionTitleProps = {
	icon: Icon;
	/** The title. As plain text its last word and the mark never part. */
	children: ReactNode;
	/** The heading's id, for `aria-labelledby` on its section. */
	id?: string;
	/** A kanji beside the title, decorative (保存, 新着). */
	mark?: string;
	/** `h3` under a page section (the result groups). */
	as?: "h2" | "h3";
	/** `sm` in a side card, where the title shares its row with buttons. */
	size?: "md" | "sm";
	/** A mouse shortcut only (a side card's fold); the keyboard needs its own control. */
	onClick?: () => void;
	className?: string;
};

/**
 * The title of a page section or side card (Search, Sources): an icon tile, the name and its kanji mark, all on one 36 px row.
 *
 * Why one row height everywhere: the open page's left column and the side cards start level, so their titles read as one line across.
 *
 * @example
 * ```tsx
 * <SectionTitle id="fresh-releases" icon={SparkleIcon} mark="新着">Fresh from your sources</SectionTitle>
 * ```
 */
export default function SectionTitle(props: SectionTitleProps): ReactNode {
	// Props
	const { icon: TitleIcon, children, id, mark, as: Heading = "h2", size = "md", onClick, className } = props;

	// Constants
	// The mark rides on the last word: alone on a line of its own it read as a stray subtitle.
	const split = mark && typeof children === "string" ? children.lastIndexOf(" ") : -1;
	const lead = split >= 0 ? `${(children as string).slice(0, split)} ` : null;
	const tail = split >= 0 ? (children as string).slice(split + 1) : children;

	return (
		<Heading
			id={id}
			onClick={onClick}
			className={cn(
				"flex min-h-9 min-w-0 items-center gap-3 font-heading leading-tight font-semibold text-foreground",
				size === "sm" ? "text-[20px]" : "text-[22px]",
				className,
			)}
		>
			<span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary ring-1 ring-primary/15 ring-inset">
				<TitleIcon weight="duotone" className="size-4.5" />
			</span>
			<span className="min-w-0">
				{lead}
				<span className="whitespace-nowrap">
					{tail}
					{mark && (
						<span aria-hidden className="ml-2 font-heading text-[12px] font-normal tracking-[0.2em] text-primary">
							{mark}
						</span>
					)}
				</span>
			</span>
		</Heading>
	);
}
