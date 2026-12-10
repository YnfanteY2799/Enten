import { ADORNMENT_ANIMATE_IN, ADORNMENT_ANIMATE_OUT, ADORNMENT_TRANSITION } from "@/components/ui/animated/form/input/shared/input-shared.ts";
import { FORM_SUCCESS_CHECK_VISIBLE_MS, type FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { AnimatePresence, m, type MotionProps } from "motion/react";
import Loader from "@/components/ui/animated/Icons/loaders/index.tsx";
import { memo, useEffect, useState, type ReactNode } from "react";
import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "@/utils/functions/helpers.ts";

type EndStatus = "loading" | "success" | "error";

type InputStateEndAdornmentProps = {
	prefersReducedMotion: boolean | null;
	state: FormControlState;
	endContent: ReactNode;
	isClearable: boolean;
	onClear: () => void;
	clearLabel: string;
};

type EndStatusIconProps = {
	status: EndStatus;
	motionProps: MotionProps;
	isClearable: boolean;
	onClear: () => void;
	clearLabel: string;
};

const REDUCED_STATUS_MOTION: MotionProps = { initial: false, animate: ADORNMENT_ANIMATE_IN };
const STATUS_MOTION: MotionProps = {
	initial: ADORNMENT_ANIMATE_OUT,
	animate: ADORNMENT_ANIMATE_IN,
	exit: ADORNMENT_ANIMATE_OUT,
	transition: ADORNMENT_TRANSITION,
};

function getEndStatus(state: FormControlState, showSuccessCheck: boolean): EndStatus | null {
	switch (state) {
		case "loading":
			return "loading";
		case "success":
			return showSuccessCheck ? "success" : null;
		case "error":
			return "error";
		default:
			return null;
	}
}

/** Loader / check / error X glyph. On error a clearable field turns the X into its clear button. */
function EndStatusIcon({ status, motionProps, isClearable, onClear, clearLabel }: EndStatusIconProps): ReactNode {
	switch (status) {
		case "loading":
			return (
				<m.span className="flex shrink-0 items-center pe-2.5 text-muted-foreground" aria-hidden {...motionProps}>
					<Loader variant="ascii-line" size={14} className="text-current" />
				</m.span>
			);
		case "success":
			return (
				<m.span className="relative z-30 flex shrink-0 items-center pe-2.5 text-green-600 dark:text-green-500" aria-hidden {...motionProps}>
					<CheckIcon className="size-4" />
				</m.span>
			);
		default:
			return isClearable ? (
				<m.button
					type="button"
					onClick={onClear}
					aria-label={clearLabel}
					className="relative z-30 flex shrink-0 items-center pe-2.5 text-destructive hover:cursor-pointer hover:text-destructive/80"
					{...motionProps}
				>
					<XIcon className="size-4" />
				</m.button>
			) : (
				<m.span className="relative z-30 flex shrink-0 items-center pe-2.5 text-destructive" aria-hidden {...motionProps}>
					<XIcon className="size-4" />
				</m.span>
			);
	}
}

/**
 * End slot: static `endContent` stays put; the loader, the timed success check and the error X stack to its right.
 * The check hides itself after {@link FORM_SUCCESS_CHECK_VISIBLE_MS}.
 *
 * @example
 * ```tsx
 * <InputStateEndAdornment state="loading" endContent={null} isClearable={false} onClear={handleClear} clearLabel="Clear input" prefersReducedMotion={false} />
 * ```
 */
export const InputStateEndAdornment = memo(function InputStateEndAdornment(props: InputStateEndAdornmentProps): ReactNode {
	// Props
	const { state, endContent, prefersReducedMotion, isClearable, onClear, clearLabel } = props;

	// State
	const [showSuccessCheck, setShowSuccessCheck] = useState<boolean>(false);

	// Constants
	const motionProps = prefersReducedMotion ? REDUCED_STATUS_MOTION : STATUS_MOTION;
	const status = getEndStatus(state, showSuccessCheck);

	// Functions
	/** Show the check only while success is fresh; hide after the toast window. */
	function syncSuccessCheck(): (() => void) | undefined {
		if (state !== "success") {
			setShowSuccessCheck(false);
			return;
		}
		setShowSuccessCheck(true);
		const timer = setTimeout((): void => setShowSuccessCheck(false), FORM_SUCCESS_CHECK_VISIBLE_MS);
		return function clearSuccessCheckTimer(): void {
			clearTimeout(timer);
		};
	}

	// Effects
	useEffect(syncSuccessCheck, [state]);

	return (
		<>
			{Boolean(endContent) && (
				<span className={cn("relative z-30 flex shrink-0 items-center text-muted-foreground [&_svg:not([class*='size-'])]:size-4", status ? "pe-1" : "pe-2.5")}>
					{endContent}
				</span>
			)}
			<AnimatePresence initial={false}>
				{status !== null && (
					<EndStatusIcon key={status} status={status} motionProps={motionProps} isClearable={isClearable} onClear={onClear} clearLabel={clearLabel} />
				)}
			</AnimatePresence>
		</>
	);
});
