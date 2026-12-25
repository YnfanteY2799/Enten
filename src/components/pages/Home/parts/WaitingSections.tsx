import { ArrowRightIcon, HourglassMediumIcon, MagnifyingGlassIcon, PlugsConnectedIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { sectionKind } from "../utils/catalog.ts";
import { cn } from "@/utils/functions/helpers.ts";
import EmptyShape from "./EmptyShape.tsx";
import { useId, type ReactNode } from "react";
import { EMPTY_ACTION } from "../utils/looks.ts";
import { Link } from "react-router";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

type WaitingSectionsProps = {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	/** Says what to do first. Off while Spotlight says it above. */
	lead: boolean;
	hasSource: boolean;
};

/**
 * The sections that have nothing because the library has nothing, together in one place, so a new Home is not a stack of the same sentence.
 * Each shows the shape it will have and opens in the builder, where it can be seen with examples.
 *
 * @example
 * ```tsx
 * <WaitingSections mode="anime" blocks={waiting} lead={false} hasSource />
 * ```
 */
export default function WaitingSections({ mode, blocks, lead, hasSource }: WaitingSectionsProps): ReactNode {
	// Hooks
	const t = useT();
	const titleId = useId();

	// Constants
	const First = hasSource ? MagnifyingGlassIcon : PlugsConnectedIcon;

	return (
		<section aria-labelledby={titleId} className="@container flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
				<div className="min-w-0">
					<SectionTitle id={titleId} icon={HourglassMediumIcon} mark="待ち">
						{t("home.waiting.title")}
					</SectionTitle>
					<p className="mt-1.5 text-[13.5px] text-pretty text-muted-foreground">{t("home.waiting.say")}</p>
				</div>
				{lead && (
					<Link to={hasSource ? "/Search" : "/Sources"} className={EMPTY_ACTION}>
						<First aria-hidden weight="bold" className="size-3.5" />
						{t(hasSource ? "home.empty.find" : "home.spot.empty.source")}
					</Link>
				)}
			</div>
			<ul className="m-0 grid list-none gap-3 p-0 @lg:grid-cols-2 @4xl:grid-cols-3">
				{blocks.map((block) => {
					const { icon: KindIcon } = sectionKind(block.type);
					return (
						<li key={block.id} className="min-w-0">
							<Link
								to={`/Home/Sections?sel=${block.id}`}
								className={cn(
									FOCUS_RING,
									"group/wait flex h-full flex-col gap-4 overflow-hidden rounded-[24px] border border-dashed border-border bg-card/40 p-4 transition-colors hover:border-primary/50 hover:bg-card/70",
								)}
							>
								<EmptyShape
									block={block}
									className="h-20 [mask-image:linear-gradient(to_right,black_45%,transparent)] opacity-75 transition-opacity duration-300 group-hover/wait:opacity-100"
								/>
								<span className="mt-auto block">
									<span className="flex items-center gap-2 text-[14.5px] font-semibold text-foreground">
										<KindIcon aria-hidden weight="duotone" className="size-4 shrink-0 text-primary" />
										<span className="min-w-0 truncate">{sectionTitle(block, undefined, t)}</span>
										<ArrowRightIcon
											aria-hidden
											weight="bold"
											className="ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-300 group-hover/wait:translate-x-0.5 group-hover/wait:text-foreground"
										/>
									</span>
									<span className="mt-1 block text-[12.5px] text-pretty text-muted-foreground">{t(`home.waiting.${block.type}`, { mode })}</span>
								</span>
							</Link>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
