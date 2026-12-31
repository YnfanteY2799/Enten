import { BookmarkSimpleIcon, BookOpenIcon, CheckCircleIcon, PauseIcon, PlayIcon, ProhibitIcon, RepeatIcon, type Icon } from "@phosphor-icons/react";
import { quickChoices } from "../utils/shelf.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem, ListStatus } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type StatusPicksProps = {
	item: LibraryItem;
	onChange: (status: ListStatus) => void;
	/** On a cover: white on dark. Only the picked one has its name, where there is room for it. */
	onArt?: boolean;
};

/** The drawing of each status. */
export const GLYPHS: Record<ListStatus, Icon> = {
	current: PlayIcon,
	completed: CheckCircleIcon,
	planning: BookmarkSimpleIcon,
	dropped: ProhibitIcon,
	paused: PauseIcon,
	repeating: RepeatIcon,
};

/**
 * The shelf a series is on, as one strip to pick from. *Paused* and *Rewatching* are only there while it is on one of them.
 *
 * @example
 * ```tsx
 * <StatusPicks item={item} onChange={(status) => edits.setStatus(item, status)} />
 * ```
 */
export default function StatusPicks({ item, onChange, onArt = false }: StatusPicksProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { status, mode, title } = item;
	const choices = quickChoices(status);

	// Functions
	function renderChoice(choice: ListStatus): ReactNode {
		const on = choice === status;
		const name = t(`library.status.${choice}`, { mode });
		const Glyph = choice === "current" && mode === "manga" ? BookOpenIcon : GLYPHS[choice];
		return (
			<button
				key={choice}
				type="button"
				title={name}
				aria-pressed={on}
				aria-label={name}
				onClick={(): void => onChange(choice)}
				className={cn(
					FOCUS_RING,
					"flex min-w-0 items-center justify-center rounded-[10px] transition-colors",
					onArt
						? cn("h-8 gap-1.5 text-[12px] font-semibold", on ? "flex-auto px-1.5" : "flex-1")
						: "h-12 flex-auto flex-col gap-1 px-1 text-[11px] leading-tight",
					onArt && (on ? "bg-white text-black" : "text-white hover:bg-white/18"),
					!onArt && (on ? "bg-foreground/12 font-semibold text-foreground" : "font-medium text-muted-foreground hover:bg-foreground/6 hover:text-foreground"),
				)}
			>
				<Glyph aria-hidden weight={on ? "fill" : "bold"} className={cn("size-4 shrink-0", on && !onArt && "text-primary")} />
				{(on || !onArt) && <span className={cn("max-w-full truncate", onArt && "hidden @min-[11rem]:block")}>{name}</span>}
			</button>
		);
	}

	return (
		<fieldset className={cn("m-0 flex min-w-0 gap-0.5 rounded-[14px] border-0 p-1", onArt ? "bg-white/12" : "bg-foreground/5")}>
			<legend className="sr-only">{t("library.status.legend", { name: title })}</legend>
			{choices.map(renderChoice)}
		</fieldset>
	);
}
