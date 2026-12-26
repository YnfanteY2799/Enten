import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { sectionKind } from "../utils/catalog.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { useId, type ReactNode } from "react";
import { Link } from "react-router";

import type { HomeBlock } from "@/api/Home/index.ts";

type WidgetCardProps = {
	block: HomeBlock;
	/** The page behind it. */
	more?: { to: string; label: string };
	/** Lies under everything, edge to edge: a print or a picture. The card itself is what it is placed in. */
	backdrop?: ReactNode;
	className?: string;
	children: ReactNode;
};

/**
 * What every widget lies on: a card as tall as its row, with its name in small and, where there is one, a way to the page behind it. Its
 * insides follow the card (`@container`), which can be anything from a third of the page to all of it.
 *
 * @example
 * ```tsx
 * <WidgetCard block={block} more={{ to: "/Downloads", label: t("home.more.downloads") }}>…</WidgetCard>
 * ```
 */
export default function WidgetCard({ block, more, backdrop, className, children }: WidgetCardProps): ReactNode {
	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const { icon: KindIcon } = sectionKind(block.type);

	return (
		<section
			aria-labelledby={id}
			className={cn(
				"@container relative isolate flex h-full min-h-52 flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card/75 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/60",
				"in-data-[design=bento]:border-0 in-data-[design=bento]:bg-card in-data-[design=bento]:shadow-[0_1px_3px_rgb(0_0_0/0.22)] dark:in-data-[design=bento]:bg-card",
				"in-data-[design=magazine]:rounded-none in-data-[design=magazine]:border-x-0 in-data-[design=magazine]:border-t-[3px] in-data-[design=magazine]:border-t-foreground/85 in-data-[design=magazine]:border-b-foreground/25 in-data-[design=magazine]:bg-transparent in-data-[design=magazine]:shadow-none dark:in-data-[design=magazine]:bg-transparent",
				// On bare paper the words line up with the rule. Over a picture they keep their margin.
				backdrop === undefined && "in-data-[design=magazine]:*:px-0",
			)}
		>
			{backdrop}
			<div className="flex items-center gap-2 px-5 pt-4">
				<KindIcon aria-hidden weight="duotone" className="size-4.5 shrink-0 text-primary" />
				<h2
					id={id}
					className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground/80 in-data-[design=magazine]:font-heading in-data-[design=magazine]:text-[17px] in-data-[design=magazine]:text-foreground"
				>
					{sectionTitle(block, undefined, t)}
				</h2>
				{more && (
					<Link
						to={more.to}
						title={more.label}
						aria-label={more.label}
						className={cn(
							FOCUS_RING,
							"-my-1.5 -mr-2 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
						)}
					>
						<ArrowRightIcon aria-hidden weight="bold" className="size-3.5" />
					</Link>
				)}
			</div>
			<div className={cn("flex min-h-0 flex-1 flex-col px-5 pt-3 pb-5", className)}>{children}</div>
		</section>
	);
}

/** One calm sentence where a widget has nothing to show. */
export function WidgetNothing({ children }: { children: ReactNode }): ReactNode {
	return <p className="my-auto max-w-prose text-[13.5px] text-pretty text-muted-foreground">{children}</p>;
}
