import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { useHomeDesign } from "../utils/design.ts";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type HomeSectionTitleProps = {
	/** For `aria-labelledby` on its section. */
	id: string;
	icon: Icon;
	mark: string;
	/** Its number on the page (`partOf`), for the *Magazine*. */
	part: number;
	children: string;
	/** What stands across from it. */
	beside?: ReactNode;
};

/**
 * The name of a section of Home, as the design of the page has it. The *Magazine* numbers them by their place on
 * the page.
 *
 * @example
 * ```tsx
 * <HomeSectionTitle id={titleId} icon={PlayIcon} mark="続き" part={1}>Continue watching</HomeSectionTitle>
 * ```
 */
export default function HomeSectionTitle({ id, icon: TitleIcon, mark, part, children, beside }: HomeSectionTitleProps): ReactNode {
	// Hooks
	const design = useHomeDesign();

	if (design === "bento") {
		return (
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
				<h2 id={id} className="flex min-w-0 items-center gap-2.5 font-heading text-[17px] leading-tight font-bold">
					<TitleIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
					<span className="min-w-0">{children}</span>
				</h2>
				{beside}
			</div>
		);
	}

	if (design === "magazine") {
		return (
			<div className="@container border-t-[3px] border-foreground/85 pt-3">
				<div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
					<h2 id={id} className="flex min-w-0 items-baseline gap-3.5 font-heading text-[clamp(1.6rem,5cqw,2.4rem)] leading-[1.05] font-bold tracking-[-0.02em]">
						{part > 0 && (
							<span aria-hidden className="text-[0.55em] font-semibold tracking-normal text-primary tabular-nums">
								{String(part).padStart(2, "0")}
							</span>
						)}
						<span className="min-w-0 text-balance">{children}</span>
					</h2>
					<div className="ml-auto flex items-center gap-5">
						{beside}
						<span aria-hidden className="font-heading text-[14px] tracking-[0.3em] text-primary">
							{mark}
						</span>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
			<SectionTitle id={id} icon={TitleIcon} mark={mark}>
				{children}
			</SectionTitle>
			{beside}
		</div>
	);
}
