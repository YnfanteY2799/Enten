import { BookOpenIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { goOnText, unitName } from "../utils/words.ts";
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
	/** In fewer words where a cover is too narrow for all of them. It stands in a `@container`. */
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
 * Goes on with a series: *Watch E12* when the episode is here, *Find E12* when it is not, and *Read Ch. 12* in the user's manga program.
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
	const read = useRead();

	// Constants
	const { next } = item;
	const way = goOnOf(item, t);
	if (!next || !way) return null;
	const keys = keyed ? "P" : undefined;

	const says = goOnText(way.kind, next, t);
	const hint = keyed ? t("library.keys.hint", { text: says, key: "P" }) : says;

	if (way.kind === "find")
		return (
			<Link to={way.path} aria-keyshortcuts={keys} className={cn(FILLED, className)} ref={ref as Ref<HTMLAnchorElement>} title={keyed ? hint : undefined}>
				<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4 shrink-0" />
				<span className="truncate">{says}</span>
			</Link>
		);
	const GoIcon = way.kind === "play" ? PlayIcon : BookOpenIcon;
	return (
		<button
			type="button"
			ref={ref as Ref<HTMLButtonElement>}
			aria-keyshortcuts={keys}
			title={short || keyed ? hint : undefined}
			onClick={(): void => {
				if (way.kind === "play") play(way.target);
				else read(way.target);
				onGo?.();
			}}
			className={cn(FILLED, className)}
		>
			<GoIcon aria-hidden weight="fill" className="size-4 shrink-0" />
			{short && way.kind === "play" ? (
				<>
					<span className="truncate @min-[10.5rem]:hidden">{t("player.watch", { unit: unitName(next, t) })}</span>
					<span className="hidden truncate @min-[10.5rem]:inline">{says}</span>
				</>
			) : (
				<span className="truncate">{says}</span>
			)}
		</button>
	);
}
