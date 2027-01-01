import type { ReactNode } from "react";

type ShelfTitleProps = {
	/** The heading's id, for `aria-labelledby` on its section. */
	id: string;
	/** Decorative, so screen readers skip it. */
	mark: string;
	children: ReactNode;
	/** One quiet line after the title. */
	aside?: ReactNode;
};

/**
 * The heading of a shelf of For you.
 *
 * @example
 * ```tsx
 * <ShelfTitle id="foryou-plan" mark="待" aside="5 series">Waiting in Plan to Watch</ShelfTitle>
 * ```
 */
export default function ShelfTitle({ id, mark, children, aside }: ShelfTitleProps): ReactNode {
	return (
		<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
			<h2 id={id} className="font-heading text-[21px] leading-tight font-bold text-balance">
				{children}
				<span aria-hidden className="ml-2.5 text-[15px] text-primary">
					{mark}
				</span>
			</h2>
			{aside !== undefined && <p className="text-[13.5px] text-muted-foreground">{aside}</p>}
		</div>
	);
}
