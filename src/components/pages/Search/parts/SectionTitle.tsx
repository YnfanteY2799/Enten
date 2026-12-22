import { cn } from "@/utils/functions/helpers.ts";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type SectionTitleProps = {
	icon: Icon;
	children: ReactNode;
	/** The heading's id, for `aria-labelledby` on its section. */
	id?: string;
	/** A kanji beside the title, decorative (保存, 新着). */
	mark?: string;
	/** `h3` under a page section (the result groups). */
	as?: "h2" | "h3";
	/** A mouse shortcut only (a side card's fold); the keyboard needs its own control. */
	onClick?: () => void;
	className?: string;
};

/**
 * The title of a Search section or side card: an icon tile, the name and its kanji mark, all on one 36 px row.
 *
 * Why one row height everywhere: the open page's left column and the side cards start level, so their titles read as one line across.
 *
 * @example
 * ```tsx
 * <SectionTitle id="fresh-releases" icon={SparkleIcon} mark="新着">Fresh from your sources</SectionTitle>
 * ```
 */
export default function SectionTitle({ icon: TitleIcon, children, id, mark, as: Heading = "h2", onClick, className }: SectionTitleProps): ReactNode {
	return (
		<Heading
			id={id}
			onClick={onClick}
			className={cn("flex min-h-9 min-w-0 items-center gap-3 font-heading text-[22px] leading-tight font-semibold text-foreground", className)}
		>
			<span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary ring-1 ring-primary/15 ring-inset">
				<TitleIcon weight="duotone" className="size-[18px]" />
			</span>
			{/* The mark flows after the last word, so a title that wraps keeps it beside its end and not out at the edge. */}
			<span className="min-w-0">
				{children}
				{mark && (
					<span aria-hidden className="ml-2 inline-block font-heading text-[12px] font-normal tracking-[0.2em] whitespace-nowrap text-primary">
						{mark}
					</span>
				)}
			</span>
		</Heading>
	);
}
