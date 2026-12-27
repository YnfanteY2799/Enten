import { CheckCircleIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import { unitName, watchText } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { targetOfItem } from "../utils/play.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { findPath } from "../utils/shelf.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode, Ref } from "react";

type GoOnButtonProps = { item: LibraryItem; onGo?: () => void; short?: boolean; className?: string; ref?: Ref<HTMLElement> };

const FILLED = cn(
	FOCUS_RING,
	"inline-flex h-10 max-w-full min-w-0 items-center gap-2 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground tabular-nums transition-colors hover:bg-primary/90",
);

/**
 * Goes on with a series: *Watch E12* when the episode is here, *Find E12* when it is not. A chapter that is here says so: reading is M10.
 * Nothing when there is nothing next.
 *
 * `onGo`: also run when it is pressed, to close what it stands in. `short`: in fewer words, for the dark foot of a cover.
 *
 * @example
 * ```tsx
 * <GoOnButton item={item} />
 * ```
 */
export default function GoOnButton({ item, onGo, short = false, className, ref }: GoOnButtonProps): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();

	// Constants
	const { next } = item;
	const target = targetOfItem(item);
	if (!next) return null;
	const unit = unitName(next, t);

	if (target)
		return (
			<button
				type="button"
				ref={ref as Ref<HTMLButtonElement>}
				title={short ? watchText(next, t) : undefined}
				onClick={(): void => {
					play(target);
					onGo?.();
				}}
				className={cn(FILLED, className)}
			>
				<PlayIcon aria-hidden weight="fill" className="size-4 shrink-0" />
				<span className="truncate">{short ? t("player.watch", { unit }) : watchText(next, t)}</span>
			</button>
		);
	if (next.fileId === null)
		return (
			<Link ref={ref as Ref<HTMLAnchorElement>} to={findPath(item)} className={cn(FILLED, className)}>
				<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4 shrink-0" />
				<span className="truncate">{t("library.hero.find", { unit })}</span>
			</Link>
		);
	return (
		<span
			title={t("library.hero.here", { unit })}
			className={cn(
				"inline-flex h-10 min-w-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold",
				short ? "border-white/25 bg-black/70 text-white" : "border-border bg-background/70",
				className,
			)}
		>
			<CheckCircleIcon aria-hidden weight="fill" className="size-4.5 shrink-0" />
			<span aria-hidden={short} className="truncate">
				{short ? unit : t("library.hero.here", { unit })}
			</span>
			{short && <span className="sr-only">{t("library.hero.here", { unit })}</span>}
		</span>
	);
}
