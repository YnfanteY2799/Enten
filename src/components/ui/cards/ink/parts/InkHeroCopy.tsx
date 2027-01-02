import { cn } from "@/utils/functions/helpers.ts";
import { SMALL_TEXT_WASH } from "../utils/textWash.ts";
import type { ReactNode } from "react";

type InkHeroCopyProps = {
	eyebrow?: ReactNode;
	title: ReactNode;
	children?: ReactNode;
	titleAs: "h1" | "h2";
	descriptionOnMobile: boolean;
	/** For a low hero: a smaller title with less room round it, and a description as wide as its column. */
	slim?: boolean;
};

/** A halo of the card surface around the title's letters, for the accent: its colour can be close to the koi's.
 * Stacked, because one shadow is too thin to count: together with the card's wash these reach about 90% right at the letters, and the accent needs 88%. */
const TITLE_HALO =
	"[text-shadow:0_0_3px_var(--ink-surface),0_0_3px_var(--ink-surface),0_0_5px_var(--ink-surface),0_0_5px_var(--ink-surface),0_0_8px_var(--ink-surface),0_0_12px_var(--ink-surface)]";

/**
 * Eyebrow, title and description column for the ink hero.
 *
 * @example
 * ```tsx
 * <InkHeroCopy titleAs="h2" title="Sources" descriptionOnMobile={false}>Search asks every source.</InkHeroCopy>
 * ```
 */
export default function InkHeroCopy({ eyebrow, title, children, titleAs: Title, descriptionOnMobile, slim = false }: InkHeroCopyProps): ReactNode {
	return (
		<div className="min-w-0">
			{eyebrow !== undefined && (
				<div className={cn(SMALL_TEXT_WASH, "text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase")}>{eyebrow}</div>
			)}
			<Title className={cn(TITLE_HALO, "font-heading leading-[1.1] font-bold text-balance max-md:text-[28px]", slim ? "text-[36px]" : "mt-3 text-[42px]")}>
				{title}
			</Title>
			{children !== undefined && (
				<p
					className={cn(
						SMALL_TEXT_WASH,
						"text-[15px] leading-relaxed text-muted-foreground",
						slim ? "mt-1" : "mt-3 max-w-[50ch]",
						!descriptionOnMobile && "max-md:hidden",
					)}
				>
					{children}
				</p>
			)}
		</div>
	);
}
