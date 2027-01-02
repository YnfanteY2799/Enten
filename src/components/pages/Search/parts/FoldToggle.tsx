import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/** `label` names what folds; `controls` is the id of its body. */
type FoldToggleProps = { label: string; open: boolean; controls: string; onClick: () => void };

/**
 * The caret at the end of a title row that folds what is under it. It is the one control a keyboard or a screen reader meets; the title
 * beside it may fold on a click too, as the bigger target.
 *
 * @example
 * ```tsx
 * <FoldToggle label="Wander by genre" open={open} controls={bodyId} onClick={toggle} />
 * ```
 */
export default function FoldToggle({ label, open, controls, onClick }: FoldToggleProps): ReactNode {
	return (
		<button
			type="button"
			aria-label={label}
			aria-expanded={open}
			aria-controls={open ? controls : undefined}
			onClick={onClick}
			className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
		>
			<CaretDownIcon aria-hidden weight="bold" className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
		</button>
	);
}
