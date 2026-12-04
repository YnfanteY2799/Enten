import { AnimatedHeightReveal } from "@/components/ui/animated/form/addons/AnimatedHeightReveal.tsx";
import { memo, type ReactNode } from "react";

type AnimatedFieldFeedbackMessageProps = {
	prefersReducedMotion: boolean | null;
	tone: "error" | "success";
	message: ReactNode;
	id: string;
};

const AnimatedFieldFeedbackMessage = memo(function AnimatedFieldFeedbackMessage({
	id,
	message,
	prefersReducedMotion,
	tone,
}: AnimatedFieldFeedbackMessageProps): ReactNode {
	const messageClassName = tone === "error" ? "pt-1.5 text-destructive text-sm" : "pt-1.5 text-green-600 text-sm dark:text-green-500";

	if (prefersReducedMotion) {
		return (
			<p id={id} role={tone === "error" ? "alert" : "status"} className={messageClassName}>
				{message}
			</p>
		);
	}

	return (
		<AnimatedHeightReveal>
			<p id={id} role={tone === "error" ? "alert" : "status"} className={messageClassName}>
				{message}
			</p>
		</AnimatedHeightReveal>
	);
});

export type AnimatedFieldErrorMessageProps = {
	errorId: string;
	message: ReactNode;
	prefersReducedMotion: boolean | null;
};

/**
 * Shared height-reveal error for field primitives — keeps Resizable shell in sync.
 * Top padding lives on the message so parent `gap` cannot snap when this unmounts.
 *
 * @example
 * ```tsx
 * <AnimatedFieldErrorMessage errorId={`${id}-error`} message={error} prefersReducedMotion={reduce} />
 * ```
 */
export const AnimatedFieldErrorMessage = memo(function AnimatedFieldErrorMessage({
	errorId,
	message,
	prefersReducedMotion,
}: AnimatedFieldErrorMessageProps): ReactNode {
	return <AnimatedFieldFeedbackMessage id={errorId} message={message} prefersReducedMotion={prefersReducedMotion} tone="error" />;
});

export type AnimatedFieldSuccessMessageProps = {
	prefersReducedMotion: boolean | null;
	successId: string;
	message: ReactNode;
};

/**
 * Shared height-reveal success for field primitives — same measure contract as the error.
 *
 * @example
 * ```tsx
 * <AnimatedFieldSuccessMessage successId={`${id}-success`} message="Saved" prefersReducedMotion={reduce} />
 * ```
 */
export const AnimatedFieldSuccessMessage = memo(function AnimatedFieldSuccessMessage({
	prefersReducedMotion,
	successId,
	message,
}: AnimatedFieldSuccessMessageProps): ReactNode {
	return <AnimatedFieldFeedbackMessage id={successId} message={message} prefersReducedMotion={prefersReducedMotion} tone="success" />;
});
