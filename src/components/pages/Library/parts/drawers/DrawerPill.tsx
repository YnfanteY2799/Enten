import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { m, useReducedMotion } from "motion/react";
import { CaretDownIcon, XIcon } from "@phosphor-icons/react";
import { drawerWords } from "../../utils/drawerWords.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { DrawerKey, ShelfFilter } from "../../utils/filter.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type DrawerPillProps = {
	mode: Mode;
	drawer: DrawerKey;
	filter: ShelfFilter;
	/** What categories are called, by their id. */
	names: ReadonlyMap<string, string>;
	/** It narrows the shelf. */
	set: boolean;
	open: boolean;
	onPress: () => void;
	onClear: () => void;
};

/**
 * One thing to filter by. Its name, or what it is set to with a × that clears it. It glides when one beside it gets wider or narrower.
 *
 * @example
 * ```tsx
 * <DrawerPill drawer="genre" mode="anime" filter={filter} names={names} set={false} open={false} onPress={open} onClear={clear} />
 * ```
 */
export default function DrawerPill({ mode, drawer, filter, names, set, open, onPress, onClear }: DrawerPillProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const words = set ? drawerWords(drawer, filter, mode, t, names) : [];
	const name = t(`library.drawer.${drawer}`);
	const told = words.length > 0;

	return (
		<m.span
			layoutDependency={filter}
			layout={reduce ? false : "position"}
			transition={{ duration: 0.28, ease: MOTION_EASE_SMOOTH }}
			data-set={told}
			data-open={open}
			className={cn(
				"inline-flex h-9 max-w-56 items-center rounded-full border text-[13.5px] transition-colors",
				told
					? "border-primary/40 bg-primary/12 font-semibold text-foreground"
					: open
						? "border-foreground/30 bg-foreground/10 font-medium text-foreground"
						: "border-border/70 bg-card/75 font-medium text-foreground/80 hover:border-foreground/30 hover:text-foreground",
			)}
		>
			<button
				type="button"
				data-drawer={drawer}
				onClick={onPress}
				aria-expanded={open}
				title={words.join(", ")}
				aria-label={told ? `${name}: ${words.join(", ")}` : name}
				className={cn(FOCUS_RING, "inline-flex h-full min-w-0 items-center gap-1.5 rounded-full pl-3.5", told ? "pr-1" : "pr-3")}
			>
				<span className="truncate">{told ? (words.length > 1 ? `${words[0]} +${words.length - 1}` : words[0]) : name}</span>
				{!told && (
					<CaretDownIcon
						aria-hidden
						weight="bold"
						className={cn("size-3 shrink-0 opacity-60 transition-transform motion-reduce:transition-none", open && "rotate-180")}
					/>
				)}
			</button>
			{told && (
				<button
					type="button"
					onClick={onClear}
					aria-label={t("library.drawer.clear", { name })}
					className={cn(
						FOCUS_RING,
						"mr-1.5 grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/12 hover:text-foreground",
					)}
				>
					<XIcon aria-hidden weight="bold" className="size-3" />
				</button>
			)}
		</m.span>
	);
}
