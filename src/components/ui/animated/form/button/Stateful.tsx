import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import { EASE_OUT, EASE_OUT_CSS, SPRING_SWAP } from "@/utils/consts/ease.ts";
import TextShimmer from "@/components/ui/animated/surface/text/Shimmer.tsx";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Loader from "@/components/ui/animated/Icons/loaders/index.tsx";
import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "@/utils/functions/helpers.ts";

import type { CommonFormStates } from "@/types/index.ts";

function shimmerWhenLoading(state: CommonFormStates, text: ReactNode, reduce: boolean): ReactNode {
	return state === "loading" && typeof text === "string" && !reduce ? <TextShimmer as="span">{text}</TextShimmer> : text;
}

/** Blur amount for labeled copy crossfades. */
const LABEL_BLUR = "blur(8px)";
const LABEL_TRANSITION = { duration: 0.2, ease: "easeInOut" } as const;

const LABEL_VARIANTS: Variants = {
	initial: { opacity: 0, scale: 0.94, filter: LABEL_BLUR },
	animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: LABEL_TRANSITION },
	exit: { opacity: 0, scale: 0.94, filter: LABEL_BLUR, transition: LABEL_TRANSITION },
};

/** Status / trailing glyphs — size is the slot class, motion is shared. */
const ICON_VARIANTS: Variants = {
	initial: { opacity: 0, scale: 0.92 },
	animate: { opacity: 1, scale: 1, transition: SPRING_SWAP },
	exit: { opacity: 0, scale: 0.92, transition: { duration: 0.16, ease: EASE_OUT } },
};

function copyForButtonState(state: CommonFormStates, loading: ReactNode, success: ReactNode, error: ReactNode, idle: ReactNode): ReactNode {
	switch (state) {
		case "loading":
			return loading;
		case "success":
			return success;
		case "error":
			return error;
		default:
			return idle;
	}
}

function IconSlot({ keyId, children, compact = false }: { keyId: string; children: ReactNode; compact?: boolean }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<m.span
			key={keyId}
			variants={ICON_VARIANTS}
			exit={reduce ? { opacity: 0 } : "exit"}
			initial={reduce ? { opacity: 0 } : "initial"}
			animate={reduce ? { opacity: 1 } : "animate"}
			transition={reduce ? { duration: 0.15 } : undefined}
			className={cn("inline-grid shrink-0 place-items-center", compact ? "size-4" : "size-6")}
		>
			{children}
		</m.span>
	);
}

/** Whole-string blur crossfade + width ease — owned here so form CTAs don't depend on ActionSwap. */
function LabelSlot({ value, children }: { value: string; children: ReactNode }): ReactNode {
	// Refs
	const measureRef = useRef<HTMLSpanElement>(null);

	// State
	const [width, setWidth] = useState<number>();

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Functions
	/** Measures now, then re-measures whenever the hidden label resizes (new text, font load). */
	function observeLabelWidth(): (() => void) | undefined {
		const node = measureRef.current;
		if (!node) return;
		const measure = (): void => {
			const nextWidth = node.offsetWidth;
			setWidth((current: number | undefined): number => (current === nextWidth ? current : nextWidth));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		return () => observer.disconnect();
	}

	// Effects
	useLayoutEffect(observeLabelWidth, []);

	return (
		<span
			className="relative inline-flex items-center overflow-hidden whitespace-nowrap"
			style={{ width, transition: reduce ? undefined : `width 220ms ${EASE_OUT_CSS}` }}
		>
			{/* Button `leading-none` makes the em box shorter than Inter ink; pad so overflow-hidden doesn't chop caps/descenders. */}
			<span ref={measureRef} aria-hidden className="invisible inline-block py-1 whitespace-nowrap">
				{children}
			</span>
			<AnimatePresence initial={false}>
				<m.span
					key={value}
					variants={LABEL_VARIANTS}
					exit={reduce ? undefined : "exit"}
					initial={reduce ? false : "initial"}
					className="absolute inset-s-0 top-0 bottom-0 inline-flex items-center"
					animate={reduce ? { opacity: 1, filter: "blur(0px)", scale: 1 } : "animate"}
				>
					{children}
				</m.span>
			</AnimatePresence>
		</span>
	);
}

export type ButtonSpinnerSize = "xs" | "sm" | "md" | "lg";

/** Pixel sizes passed to the shared {@link Loader} for each spinner token. */
const LOADER_PX: Record<ButtonSpinnerSize, number> = { xs: 14, sm: 16, md: 20, lg: 24 };

/** `labeled` = state copy + leading status. `icons` = glyph-only face. `trailing` = stable label + stateful trailing icon. */
export type ButtonStateDisplay = "labeled" | "icons" | "trailing";

export type ButtonStatefulContentProps = {
	/** Loader glyph size while loading. @default `"xs"` */
	loadingSpinnerSize?: ButtonSpinnerSize;
	stateDisplay?: ButtonStateDisplay;
	loadingText?: ReactNode;
	successText?: ReactNode;
	state: CommonFormStates;
	errorText?: ReactNode;
	children: ReactNode;
	icon?: ReactNode;
};

export interface IStatusIconProps {
	loadingSpinnerSize: ButtonSpinnerSize;
	state: CommonFormStates;
	compact?: boolean;
}

function StatusIcons({ state, loadingSpinnerSize, compact = false, idleIcon }: IStatusIconProps & { idleIcon?: ReactNode }): ReactNode {
	return (
		<AnimatePresence initial={false} mode="wait">
			{state === "idle" && idleIcon ? (
				<IconSlot key="idle-icon" keyId="idle-icon" compact={compact}>
					{idleIcon}
				</IconSlot>
			) : null}
			{state === "loading" ? (
				<IconSlot key="loading-icon" keyId="loading-icon" compact>
					<Loader variant="ascii-line" size={LOADER_PX[loadingSpinnerSize]} className="text-current" />
				</IconSlot>
			) : null}
			{state === "success" ? (
				<IconSlot key="success-icon" keyId="success-icon" compact={compact}>
					<CheckIcon weight="bold" className="h-4 w-4" />
				</IconSlot>
			) : null}
			{state === "error" ? (
				<IconSlot key="error-icon" keyId="error-icon" compact={compact}>
					<XIcon weight="bold" className="h-4 w-4" />
				</IconSlot>
			) : null}
		</AnimatePresence>
	);
}

type ButtonFaceProps = {
	state: CommonFormStates;
	loadingSpinnerSize: ButtonSpinnerSize;
	children: ReactNode;
	icon: ReactNode;
	reduce: boolean;
	statusAnnouncement: ReactNode;
};

function StatusAnnouncement({ children }: { children: ReactNode }): ReactNode {
	return children === null || children === undefined ? null : <span className="sr-only">{children}</span>;
}

function IdleFace({ children, icon }: { children: ReactNode; icon: ReactNode }): ReactNode {
	return (
		<span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
			{children}
			{icon ? <span className="inline-grid size-4 shrink-0 place-items-center">{icon}</span> : null}
		</span>
	);
}

function StateGlyph({ state, loadingSpinnerSize }: { state: CommonFormStates; loadingSpinnerSize: ButtonSpinnerSize }): ReactNode {
	return (
		<span className="inline-grid size-5 place-items-center">
			{state === "loading" ? <Loader variant="ascii-line" size={LOADER_PX[loadingSpinnerSize]} className="text-current" /> : null}
			{state === "success" ? <CheckIcon weight="bold" className="size-5" /> : null}
			{state === "error" ? <XIcon weight="bold" className="size-5" /> : null}
		</span>
	);
}

function IconsFace({ state, loadingSpinnerSize, children, icon, reduce, statusAnnouncement }: ButtonFaceProps): ReactNode {
	return (
		<span aria-live="polite" className="relative inline-grid place-items-center">
			{/* Width lock: idle label reserves space so the control doesn't shrink on status. */}
			<span className="invisible col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap" aria-hidden>
				{children}
				{icon ? <span className="inline-grid size-4 shrink-0 place-items-center">{icon}</span> : null}
			</span>
			{/* Full-bleed overlay so label→glyph doesn't collapse sideways mid-swap. */}
			<span className="relative col-start-1 row-start-1 flex size-full min-h-4 items-center justify-center overflow-hidden">
				<AnimatePresence initial={false}>
					<m.span
						key={state}
						aria-hidden
						className="absolute inset-0 flex items-center justify-center"
						initial={reduce ? false : { opacity: 0, filter: "blur(6px)", scale: 0.96 }}
						animate={reduce ? { opacity: 1 } : { opacity: 1, filter: "blur(0px)", scale: 1 }}
						exit={reduce ? undefined : { opacity: 0, filter: "blur(6px)", scale: 0.96 }}
						transition={{ duration: 0.2, ease: "easeInOut" }}
					>
						{state === "idle" ? <IdleFace icon={icon}>{children}</IdleFace> : <StateGlyph state={state} loadingSpinnerSize={loadingSpinnerSize} />}
					</m.span>
				</AnimatePresence>
			</span>
			<StatusAnnouncement>{statusAnnouncement}</StatusAnnouncement>
		</span>
	);
}

function TrailingFace({ state, loadingSpinnerSize, children, icon, reduce, statusAnnouncement }: ButtonFaceProps): ReactNode {
	return (
		<span aria-live="polite" className="relative inline-flex items-center justify-center gap-1.5">
			<span className="whitespace-nowrap">{shimmerWhenLoading(state, children, reduce)}</span>
			{/* Reserved trailing slot — idle icon morphs into spinner / check / X; label never moves. */}
			<span className="inline-grid size-6 shrink-0 place-items-center overflow-hidden">
				<StatusIcons state={state} loadingSpinnerSize={loadingSpinnerSize} idleIcon={icon} />
			</span>
			<StatusAnnouncement>{statusAnnouncement}</StatusAnnouncement>
		</span>
	);
}

function LabeledFace({
	state,
	loadingSpinnerSize,
	icon,
	reduce,
	statusAnnouncement,
	stateText,
	textKey,
}: Omit<ButtonFaceProps, "children"> & { stateText: ReactNode; textKey: string }): ReactNode {
	// Constants
	const showLeading = state === "loading" || state === "success" || state === "error";
	const showTrailing = icon !== null && icon !== undefined;

	return (
		<span aria-live="polite" className="relative inline-flex items-center justify-center gap-1.5">
			{showLeading ? (
				<span className="inline-grid size-6 shrink-0 place-items-center overflow-hidden">
					<StatusIcons state={state} loadingSpinnerSize={loadingSpinnerSize} />
				</span>
			) : null}

			<LabelSlot value={textKey}>{shimmerWhenLoading(state, stateText, reduce)}</LabelSlot>

			{showLeading && !showTrailing ? <span aria-hidden className="size-6 shrink-0" /> : null}

			{showTrailing ? (
				<span className="inline-grid size-6 shrink-0 place-items-center overflow-hidden">
					<AnimatePresence initial={false}>
						{state === "idle" ? (
							<IconSlot key="idle-icon" keyId="idle-icon">
								{icon}
							</IconSlot>
						) : null}
					</AnimatePresence>
				</span>
			) : null}
			<StatusAnnouncement>{statusAnnouncement}</StatusAnnouncement>
		</span>
	);
}

/**
 * Animated face for controlled `state` — width-stable swaps so the button
 * doesn't jump when copy / glyphs change. Used by {@link Button} when `state`,
 * `icon`, or `stateDisplay="icons"` is set.
 *
 * `labeled` keeps the copy optically centered. Status glyphs sit to the left of
 * the label; a matching empty slot on the right cancels the shift.
 *
 * @example
 * ```tsx
 * <Button state={status} loadingText="Saving">
 *   Save
 * </Button>
 * ```
 */
export function ButtonStatefulContent(props: ButtonStatefulContentProps): ReactNode {
	// Props
	const {
		icon,
		state,
		children,
		successText = "Done",
		loadingText = "Loading",
		errorText = "Try again",
		loadingSpinnerSize = "xs",
		stateDisplay = "labeled",
	} = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const stateText = copyForButtonState(state, loadingText, successText, errorText, children);
	const textKey = typeof stateText === "string" ? `${state}-${stateText}` : state;
	const statusAnnouncement = copyForButtonState(state, loadingText, successText, errorText, null);

	switch (stateDisplay) {
		case "icons":
			return (
				<IconsFace state={state} loadingSpinnerSize={loadingSpinnerSize} icon={icon} reduce={reduce} statusAnnouncement={statusAnnouncement}>
					{children}
				</IconsFace>
			);
		case "trailing":
			return (
				<TrailingFace state={state} loadingSpinnerSize={loadingSpinnerSize} icon={icon} reduce={reduce} statusAnnouncement={statusAnnouncement}>
					{children}
				</TrailingFace>
			);
		default:
			return (
				<LabeledFace
					state={state}
					loadingSpinnerSize={loadingSpinnerSize}
					icon={icon}
					reduce={reduce}
					statusAnnouncement={statusAnnouncement}
					stateText={stateText}
					textKey={textKey}
				/>
			);
	}
}
