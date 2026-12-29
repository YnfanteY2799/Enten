import { CheckCircleIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import { unitName, watchText } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { goOnOf } from "../utils/play.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode, Ref } from "react";

type GoOnButtonProps = {
	item: LibraryItem;
	/** Also run when it plays, to close what it stands in. */
	onGo?: () => void;
	/** In fewer words, for the dark foot of a cover. */
	short?: boolean;
	/** The key P does the same where it stands: the tooltip says so. */
	keyed?: boolean;
	className?: string;
	ref?: Ref<HTMLElement>;
};

const FILLED = cn(
	FOCUS_RING,
	"inline-flex h-10 max-w-full min-w-0 items-center gap-2 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground tabular-nums transition-colors hover:bg-primary/90",
);

/**
 * Goes on with a series: *Watch E12* when the episode is here, *Find E12* when it is not. A chapter that is here says so: reading is M10.
 * Nothing when there is nothing next.
 *
 * @example
 * ```tsx
 * <GoOnButton item={item} />
 * ```
 */
export default function GoOnButton({ item, onGo, short = false, keyed = false, className, ref }: GoOnButtonProps): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();

	// Constants
	const { next } = item;
	const way = goOnOf(item);
	if (!next || !way) return null;
	const unit = unitName(next, t);
	const keys = keyed ? "P" : undefined;
	const hint = (text: string): string => (keyed ? t("library.keys.hint", { text, key: "P" }) : text);

	if (way.kind === "play")
		return (
			<button
				type="button"
				ref={ref as Ref<HTMLButtonElement>}
				aria-keyshortcuts={keys}
				title={short || keyed ? hint(watchText(next, t)) : undefined}
				onClick={(): void => {
					play(way.target);
					onGo?.();
				}}
				className={cn(FILLED, className)}
			>
				<PlayIcon aria-hidden weight="fill" className="size-4 shrink-0" />
				<span className="truncate">{short ? t("player.watch", { unit }) : watchText(next, t)}</span>
			</button>
		);
	if (way.kind === "find")
		return (
			<Link
				to={way.path}
				aria-keyshortcuts={keys}
				className={cn(FILLED, className)}
				ref={ref as Ref<HTMLAnchorElement>}
				title={keyed ? hint(t("library.hero.find", { unit })) : undefined}
			>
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
