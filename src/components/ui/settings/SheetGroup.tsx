import type { ReactNode } from "react";

type SheetGroupProps = {
	/** Its place in the page, so the sheet can open at it. */
	id: string;
	title: string;
	summary: string;
	/** Stands between the summary and the rows, without their card. */
	lead?: ReactNode;
	/** The rows. */
	children: ReactNode;
};

/**
 * One kind of setting in a page's settings sheet: a heading, one sentence on what it is for, and its rows on a card of their own.
 *
 * @example
 * ```tsx
 * <SheetGroup id="dl-settings-disk" title="Disk" summary="Room to keep free."><SwitchRow … /></SheetGroup>
 * ```
 */
export default function SheetGroup({ id, title, summary, lead, children }: SheetGroupProps): ReactNode {
	return (
		<section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-2">
			<h3 id={`${id}-title`} className="px-1 font-heading text-[16px] leading-snug font-bold tracking-tight">
				{title}
			</h3>
			<p className="mt-0.5 mb-2.5 px-1 text-[12.5px] leading-snug text-muted-foreground">{summary}</p>
			{lead}
			<div className="rounded-2xl border border-border/70 bg-card/60 px-4.5">{children}</div>
		</section>
	);
}
