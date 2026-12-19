import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type PageHeaderProps = {
	title: string;
	eyebrow: string;
	/** Kanji printed after the title. Decorative, so screen readers skip it. */
	mark: string;
	className?: string;
	/** Actions on the right. */
	children?: ReactNode;
};

/**
 * Page title row: eyebrow, title with its kanji, and optional actions.
 *
 * @example
 * ```tsx
 * <PageHeader eyebrow="Anime downloads" title="Downloads" mark="流">
 *   <Button onClick={add}>Add magnet</Button>
 * </PageHeader>
 * ```
 */
export default function PageHeader({ title, eyebrow, mark, className, children }: PageHeaderProps): ReactNode {
	return (
		<div className={cn("flex items-end justify-between gap-6 pb-6", className)}>
			<div className="min-w-0">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{eyebrow}</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{title}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						{mark}
					</span>
				</h1>
			</div>
			{children}
		</div>
	);
}
