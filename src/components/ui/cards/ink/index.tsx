import { cn } from "@/utils/functions/helpers.ts";
import InkHeroAside from "./parts/InkHeroAside.tsx";
import InkHeroCopy from "./parts/InkHeroCopy.tsx";
import { useReducedMotion } from "motion/react";
import InkCard from "./InkCard.tsx";

import type { InkCardProps } from "./InkCard.tsx";
import type { ReactNode } from "react";

export type InkHeroProps = Omit<InkCardProps, "children" | "cardClassName"> & {
	/** Small uppercase line above the title. */
	eyebrow?: ReactNode;
	/** The headline. Wrap the accented part in `InkAccent`. */
	title: ReactNode;
	/** The paragraph under the title. Hidden below `md` unless `descriptionOnMobile`. */
	children?: ReactNode;
	/** Right side card (status card, stats, a button row). Drops under the text below `lg`. */
	aside?: ReactNode;
	titleAs?: "h1" | "h2";
	descriptionOnMobile?: boolean;
};

/**
 * A light wash of the card surface behind the text block. The koi stays visible through it, so you can see it come to the cursor.
 *
 * Why 62%: the large title needs 3:1 and keeps it from 57% up, in every palette and theme, over any koi.
 * The small muted text needs 4.5:1, which takes 96%, so `InkHeroCopy` puts that much right behind those lines and nowhere else.
 * Why a wash and not a blend mode: `mix-blend-mode` changes the letters' colour with whatever swims under them, so the accent can lose its
 * palette colour, and it cannot promise a contrast ratio.
 * Trap: it sits at `-z-[5]`, above the scene (`-z-10`) and below the text, and inside the card, so the jump overlay (`z-20`) stays above it.
 * On phones the text block spans the full width, so the wash holds full strength further across (`max-md`).
 *
 * @example
 * ```tsx
 * <InkTextWash />
 * ```
 */
/** The soft surface behind a hero's left column, so its text reads over the sky. Heroes built on `InkCard` alone put it first. */
export function InkTextWash(): ReactNode {
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-0 z-[-5] bg-[linear-gradient(to_right,var(--wash)_0%,var(--wash)_44%,transparent_66%)] [--wash:color-mix(in_srgb,var(--ink-surface)_62%,transparent)] max-md:bg-[linear-gradient(to_right,var(--wash)_0%,var(--wash)_75%,transparent_100%)]"
		/>
	);
}

/**
 * The part of a hero title that takes the mode ink (`--primary`).
 *
 * @example
 * ```tsx
 * <InkHero title={<>Nine sources on, <InkAccent>all answering</InkAccent></>} />
 * ```
 */
export function InkAccent({ children }: { children: ReactNode }): ReactNode {
	return <em className="text-primary not-italic">{children}</em>;
}

/**
 * The ink hero card: a title block and an optional aside over a living pond. The sky follows the hour and the season,
 * and a random koi swims through it, bursting, gliding, coming over to look at the cursor, and now and then
 * jumping clean out of the card.
 *
 * Why one component: Sources, Following, Library, Downloads, Search, Music, History, For you and Stats share this shape, so each screen
 * supplies words and an aside and nothing else.
 * Trap: the motion pauses when the card is off screen or the tab is hidden, and it holds one frame under `prefers-reduced-motion`.
 * Theme, palette, hour and hemisphere come from the app (`useTheme`, the layout context), so a screen passes none of them.
 * Props `time`, `season`, `hour`, `date`, `seed` and `koi` exist for previews and tests; real screens leave them out.
 *
 * @example
 * ```tsx
 * <InkHero eyebrow="Sources" glyph="源" title={<>Nine sources on, <InkAccent>all answering</InkAccent></>} aside={<StatusCard />}>
 *   Search asks every source that is switched on.
 * </InkHero>
 * ```
 */
export default function InkHero({ eyebrow, title, children, aside, titleAs = "h2", descriptionOnMobile = false, ...card }: InkHeroProps): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<InkCard {...card}>
			<InkTextWash />
			<div className={cn("grid items-center gap-8 max-lg:grid-cols-1", aside === undefined ? "grid-cols-1" : "grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
				<InkHeroCopy eyebrow={eyebrow} title={title} titleAs={titleAs} descriptionOnMobile={descriptionOnMobile}>
					{children}
				</InkHeroCopy>
				{aside !== undefined && <InkHeroAside aside={aside} reduced={reduced} />}
			</div>
		</InkCard>
	);
}
