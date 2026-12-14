import type { ReactNode } from "react";

type SecurityBandProps = {
	title: string;
	mark: string;
	children: ReactNode;
};

/**
 * One Security pane block: Mincho heading + kanji, then a bordered card of rows.
 *
 * @example
 * ```tsx
 * <SecurityBand title="App lock" mark="鍵">…</SecurityBand>
 * ```
 */
export default function SecurityBand({ title, mark, children }: SecurityBandProps): ReactNode {
	return (
		<section className="min-w-0">
			<h3 className="mb-3 flex items-baseline gap-2.5 font-heading text-[22px] leading-none font-bold tracking-[-0.02em] max-md:text-[18px]">
				{title}
				<span aria-hidden className="text-[12px] font-semibold tracking-[0.28em] text-primary/85">
					{mark}
				</span>
			</h3>
			<div className="rounded-[16px] border border-border/70 bg-foreground/1.5 px-4 max-md:px-3">{children}</div>
		</section>
	);
}
