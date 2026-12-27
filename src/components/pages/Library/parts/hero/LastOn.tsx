import { MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import { findPath, shelfPath } from "../../utils/shelf.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import { unitName, watchText } from "../../utils/words.ts";
import { targetOfItem } from "../../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const CHIP = cn(FOCUS_RING, "inline-flex h-10 min-w-0 items-center gap-2 rounded-full pr-4 pl-1.5 text-[14px] font-semibold transition-colors");
const QUIET = "max-w-60 border border-border/70 bg-card/85 hover:border-foreground/30 hover:bg-card";
const MAIN = "max-w-80 bg-primary text-primary-foreground hover:bg-primary/90";

/**
 * The series you were on last, as one small button that goes on with it: plays the next episode when it is here, else opens where to find it.
 *
 * `main`: it is the one thing to press, so it takes the ink.
 *
 * @example
 * ```tsx
 * <LastOn item={item} />
 * ```
 */
export default function LastOn({ item, main = false }: { item: LibraryItem; main?: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();

	// Constants
	const { next, title } = item;
	if (!next) return null;
	const target = targetOfItem(item);
	const unit = unitName(next, t);
	const missing = next.fileId === null;
	const says = target ? watchText(next, t) : missing ? t("library.hero.find", { unit }) : t("library.hero.here", { unit });
	const look = cn(CHIP, main ? MAIN : QUIET);
	const Icon = missing ? MagnifyingGlassIcon : PlayIcon;

	const inside = (
		<>
			<ShelfPicture item={item} className="size-7.5 shrink-0 rounded-full" />
			<span className="truncate">{title}</span>
			<span className={cn("flex shrink-0 items-center gap-1 tabular-nums", !main && "text-foreground/80")}>
				{(target || missing) && <Icon aria-hidden weight="fill" className={cn("size-3", !main && "text-primary")} />}
				{unit}
			</span>
		</>
	);

	if (target)
		return (
			<button type="button" title={says} aria-label={`${title}: ${says}`} onClick={(): void => play(target)} className={look}>
				{inside}
			</button>
		);
	return (
		<Link title={says} aria-label={`${title}: ${says}`} to={missing ? findPath(item) : shelfPath(item)} className={look}>
			{inside}
		</Link>
	);
}
