import { cn } from "@/utils/functions/helpers.ts";
import type { ReactNode } from "react";

type InkHeroCopyProps = {
	eyebrow?: ReactNode;
	title: ReactNode;
	children?: ReactNode;
	titleAs: "h1" | "h2";
	descriptionOnMobile: boolean;
};

/**
 * Eyebrow, title and description column for the ink hero.
 *
 * @example
 * ```tsx
 * <InkHeroCopy titleAs="h2" title="Sources" descriptionOnMobile={false}>Search asks every source.</InkHeroCopy>
 * ```
 */
export default function InkHeroCopy({ eyebrow, title, children, titleAs: Title, descriptionOnMobile }: InkHeroCopyProps): ReactNode {
	return (
		<div className="min-w-0">
			{eyebrow !== undefined && <div className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">{eyebrow}</div>}
			<Title className="mt-3 font-heading text-[42px] leading-[1.1] font-bold text-balance max-md:text-[28px]">{title}</Title>
			{children !== undefined && (
				<p className={cn("mt-3 max-w-[50ch] text-[15px] leading-relaxed text-muted-foreground", !descriptionOnMobile && "max-md:hidden")}>{children}</p>
			)}
		</div>
	);
}
