import { useReducedMotion, m } from "motion/react";
import { HeartIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type HeartButtonProps = {
	title: string;
	on: boolean;
	onChange: (on: boolean) => void;
	/** Over artwork the button is dark with white lines, whatever the theme. */
	onArt?: boolean;
	/** In a list with one tab stop. */
	tabIndex?: number;
	className?: string;
};

/**
 * The heart that makes a series, or someone behind it, a favorite (F157).
 *
 * @example
 * ```tsx
 * <HeartButton title={item.title} on={item.favorite !== null} onChange={(on) => edits.setFavorite(item, on)} />
 * ```
 */
export default function HeartButton({ title, on, onChange, onArt = false, tabIndex, className }: HeartButtonProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	return (
		<button
			type="button"
			aria-pressed={on}
			tabIndex={tabIndex}
			title={t("library.editor.favorite")}
			aria-label={t("library.favorite", { name: title })}
			onClick={(): void => onChange(!on)}
			className={cn(
				FOCUS_RING,
				"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
				onArt ? "bg-black/65 text-white hover:bg-black/80" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
				className,
			)}
		>
			<m.span
				key={String(on)}
				initial={reduce || !on ? false : { scale: 0.6 }}
				animate={{ scale: 1 }}
				transition={{ type: "spring", stiffness: 520, damping: 16 }}
			>
				<HeartIcon
					aria-hidden
					weight={on ? "fill" : "bold"}
					className={cn("size-[55%] min-h-4 min-w-4", on && (onArt ? "text-rose-400" : "text-rose-600 dark:text-rose-400"))}
				/>
			</m.span>
		</button>
	);
}
