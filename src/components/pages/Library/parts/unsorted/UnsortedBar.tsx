import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { CheckIcon, ProhibitIcon, StackIcon, XIcon } from "@phosphor-icons/react";
import { BAR_BUTTON, BAR_WORDS } from "../several/classes.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, type ReactNode } from "react";
import { m } from "motion/react";

type UnsortedBarProps = {
	/** Names that are ticked, and how many of them have a suggestion. */
	count: number;
	guessed: number;
	/** Every name in the list is ticked. */
	all: boolean;
	shown: number;
	busy: boolean;
	onAll: () => void;
	/** Gives each one the series Enten suggests for it. */
	onTake: () => void;
	/** Asks for one series for all of them. */
	onOne: () => void;
	/** *Not a series*. */
	onLeave: () => void;
	onStop: () => void;
};

/** The toasts stand over the bar by this much. */
const LIFT = "4.5rem";

/**
 * What to do with the ticked names of *Unsorted*, at the foot of the window. Esc takes the ticks away.
 *
 * Trap: `--toast-lift` makes the toasts stand over it.
 *
 * @example
 * ```tsx
 * <UnsortedBar count={3} guessed={2} all={false} shown={12} busy={false} onAll={all} onTake={take} onOne={askOne} onLeave={leave} onStop={stop} />
 * ```
 */
export default function UnsortedBar({ count, guessed, all, shown, busy, onAll, onTake, onOne, onLeave, onStop }: UnsortedBarProps): ReactNode {
	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		document.documentElement.style.setProperty("--toast-lift", LIFT);
		return (): void => void document.documentElement.style.removeProperty("--toast-lift");
	}, []);

	useEffect(() => {
		function onKey(event: KeyboardEvent): void {
			// A menu or a dialog that closes with it has said so by now.
			if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="menu"], [role="dialog"]')) onStop();
		}
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, [onStop]);

	return (
		<m.section
			data-unsorted-bar
			aria-label={t("library.unsorted.bar")}
			initial={{ opacity: 0, y: 28 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: 28 }}
			transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
			className="sticky bottom-5 z-30 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center justify-center gap-0.5 rounded-[26px] border border-foreground/14 bg-popover p-1.5 text-popover-foreground shadow-xl"
		>
			<p role="status" className="px-3 text-[13.5px] font-semibold tabular-nums">
				{t("library.several.count", { count })}
			</p>
			<button type="button" data-tick-all onClick={onAll} className={BAR_BUTTON}>
				{all ? t("library.several.none") : t("library.several.all", { count: shown })}
			</button>
			<span aria-hidden className="mx-1 h-5 w-px bg-border" />
			<button type="button" data-one-series disabled={busy} title={t("library.unsorted.one")} onClick={onOne} className={BAR_BUTTON}>
				<StackIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.unsorted.one")}</span>
			</button>
			<button type="button" data-leave-all disabled={busy} title={t("library.unsorted.leave")} onClick={onLeave} className={BAR_BUTTON}>
				<ProhibitIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.unsorted.leave")}</span>
			</button>
			<button
				type="button"
				data-take-all
				onClick={onTake}
				disabled={busy || guessed === 0}
				className={cn(
					FOCUS_RING,
					"ms-1 inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-40",
				)}
			>
				<CheckIcon aria-hidden weight="bold" className="size-4" />
				{t("library.unsorted.takeAll", { count: guessed })}
			</button>
			<button
				type="button"
				onClick={onStop}
				title={t("library.unsorted.untick")}
				aria-label={t("library.unsorted.untick")}
				className={cn(BAR_BUTTON, "px-2.5")}
			>
				<XIcon aria-hidden weight="bold" className="size-4" />
			</button>
		</m.section>
	);
}
