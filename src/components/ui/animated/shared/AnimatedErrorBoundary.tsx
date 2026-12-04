import { Component, type ErrorInfo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

type AnimatedErrorBoundaryProps = { children: ReactNode; label?: string; className?: string; fallback?: ReactNode };
type AnimatedErrorBoundaryState = { error: Error | null };

/**
 * Static fallback used by {@link AnimatedErrorBoundary} when a subtree throws.
 *
 * @example
 * ```tsx
 * <AnimatedErrorFallback label="Navbar" />
 * ```
 */
export function AnimatedErrorFallback({ label = "Component", className }: { label?: string; className?: string }): ReactNode {
	return (
		<div
			role="alert"
			data-slot="animated-error-fallback"
			className={cn("rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive", className)}
		>
			{label} failed to render.
		</div>
	);
}

/**
 * Catches render errors in animated subtrees so one throw does not blank the page.
 * Logs to console; swap `fallback` if the default alert copy is wrong for the surface.
 *
 * @example
 * ```tsx
 * <AnimatedErrorBoundary label="Card"><PublicationCard {...row} /></AnimatedErrorBoundary>
 * ```
 */
export class AnimatedErrorBoundary extends Component<AnimatedErrorBoundaryProps, AnimatedErrorBoundaryState> {
	override state: AnimatedErrorBoundaryState = { error: null };

	static getDerivedStateFromError(error: Error): AnimatedErrorBoundaryState {
		return { error };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error("[animated]", error, info.componentStack);
	}

	override render(): ReactNode {
		return this.state.error
			? (this.props.fallback ?? <AnimatedErrorFallback label={this.props.label} className={this.props.className} />)
			: this.props.children;
	}
}
