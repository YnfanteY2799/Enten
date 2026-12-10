import { ADORNMENT_TRANSITION, CLEAR_ADORNMENT_MOTION } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import { memo, useMemo, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

type InputClearAdornmentProps = {
	prefersReducedMotion: boolean | null;
	onClear: () => void;
	clearLabel: string;
	showClear: boolean;
};

/**
 * Opacity + scale clear button. The slot stays mounted (collapsed to `max-w-0`) so showing it never needs a layout pass,
 * and `memo` keyed on `showClear` lets keystrokes skip re-renders after the first character.
 *
 * @example
 * ```tsx
 * <InputClearAdornment showClear={hasValue} onClear={handleClear} clearLabel="Clear input" prefersReducedMotion={false} />
 * ```
 */
export const InputClearAdornment = memo(function InputClearAdornment({
	showClear,
	onClear,
	clearLabel,
	prefersReducedMotion,
}: InputClearAdornmentProps): ReactNode {
	// Memoized Constants
	const clearAnimate = useMemo(
		() => (prefersReducedMotion ? { opacity: showClear ? 1 : 0, scale: 1 } : showClear ? CLEAR_ADORNMENT_MOTION.visible : CLEAR_ADORNMENT_MOTION.hidden),
		[prefersReducedMotion, showClear],
	);

	return (
		<m.button
			type="button"
			initial={false}
			onClick={onClear}
			animate={clearAnimate}
			aria-label={clearLabel}
			tabIndex={showClear ? 0 : -1}
			transition={ADORNMENT_TRANSITION}
			aria-hidden={!showClear || undefined}
			className={cn(
				"flex size-6 shrink-0 items-center justify-center rounded-sm pr-1 text-muted-foreground hover:text-foreground",
				!showClear && "pointer-events-none max-w-0 overflow-hidden p-0 pe-0 opacity-0",
			)}
		>
			<XIcon className="size-4" />
		</m.button>
	);
});
