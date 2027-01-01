import { DotsSixVerticalIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { PointerEvent, ReactNode } from "react";

type SectionGripProps = {
	/** What it moves. */
	name: string;
	className: string;
	onGrab: (event: PointerEvent) => void;
	/** One place earlier or later, from the keyboard. */
	onStep: (by: -1 | 1) => void;
};

/**
 * The handle in the corner of a section of the Calendar: drag it, or focus it and press the arrow keys.
 *
 * @example
 * ```tsx
 * <SectionGrip name="Up next" className="top-3 right-3" onGrab={grab} onStep={step} />
 * ```
 */
export default function SectionGrip({ name, className, onGrab, onStep }: SectionGripProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const label = t("home.preview.drag", { name });

	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			onPointerDown={onGrab}
			onKeyDown={(event): void => {
				const back = event.key === "ArrowUp" || event.key === "ArrowLeft";
				if (!back && event.key !== "ArrowDown" && event.key !== "ArrowRight") return;
				event.preventDefault();
				onStep(back ? -1 : 1);
			}}
			className={cn(
				FOCUS_RING,
				"absolute z-10 grid size-8 cursor-grab touch-none place-items-center rounded-full text-foreground/65 transition-colors hover:bg-foreground/10 hover:text-foreground active:cursor-grabbing pointer-coarse:size-11",
				className,
			)}
		>
			<DotsSixVerticalIcon aria-hidden weight="bold" className="size-4.5" />
		</button>
	);
}
