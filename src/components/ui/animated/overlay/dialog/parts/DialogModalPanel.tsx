import { sizeClasses, type DialogScrollMode, type ModalPosition, type ModalSize } from "@/components/ui/animated/overlay/dialog/utils.ts";
import DialogPanelCloseButton from "@/components/ui/animated/overlay/dialog/parts/DialogPanelCloseButton.tsx";
import { useDialogPanelMotion } from "@/components/ui/animated/overlay/dialog/utils/useDialogPanelMotion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";
import { m } from "motion/react";

import type { DialogPanelProps } from "@/components/ui/animated/overlay/dialog/utils/dialog-panel-types";

function isChromelessClassName(className: string | undefined): boolean {
	return Boolean(className?.includes("bg-transparent") || className?.includes("p-0"));
}

function modalContentClassName(isSlidePosition: boolean, isChromeless: boolean, scrollInside: boolean, hasDialogBody: boolean): string {
	return cn(
		"flex min-h-0 flex-1 flex-col",
		isSlidePosition && "h-full",
		!isChromeless && "p-6",
		scrollInside && (hasDialogBody ? "overflow-hidden" : "scrollbar-thin overflow-y-auto overscroll-contain"),
	);
}

function modalShellClassName(size: ModalSize, position: ModalPosition, scrollMode: DialogScrollMode, className: string | undefined): string {
	const isFullscreenSize = size === "fullscreen";
	const isSlidePosition = position === "left" || position === "right";
	const scrollInside = scrollMode === "inside";
	return cn(
		"pointer-events-auto relative flex flex-col bg-background outline-none",
		isFullscreenSize
			? "fixed inset-0 h-screen w-screen"
			: isSlidePosition
				? cn(
						"flex h-full min-h-0 w-full flex-1 flex-col shadow-2xl",
						position === "left" ? "border-r border-border" : "border-l border-border",
						scrollInside && "overflow-hidden",
					)
				: cn("relative w-[calc(100vw-2rem)] shrink-0 rounded-2xl border border-border shadow-lg", sizeClasses[size]),
		scrollInside && !isFullscreenSize && !isSlidePosition ? "max-h-[85vh] min-h-0" : "",
		// Whole panel scrolls together (HeroUI `outside`) — wrapper in Content owns the overflow for centered modals.
		scrollMode === "outside" && isSlidePosition && "min-h-0 overflow-y-auto overscroll-contain",
		className,
	);
}

/** @internal Desktop centered or edge-docked panel. */
export default function DialogModalPanel(props: DialogPanelProps): ReactNode {
	// Props
	const { children, className, panelZIndex, size, scrollMode, dismissible, animation, position, reduceMotion, showCloseButton, hasDialogBody } = props;

	// Hooks
	const { effectiveAnimation, springConfig, exitTransition, animationVariant } = useDialogPanelMotion(animation, reduceMotion, false, position);

	// Constants
	const isSlidePosition = position === "left" || position === "right";
	const scrollInside = scrollMode === "inside";
	const desktopRadius = size === "fullscreen" ? "0px" : "1rem";
	const borderRadius = effectiveAnimation === "morph" ? undefined : desktopRadius;

	// Memoized Constants
	const panelAnimate = useMemo(
		() => ({ ...animationVariant.animate, ...(borderRadius !== undefined && { borderRadius }), transition: springConfig }),
		[animationVariant.animate, borderRadius, springConfig],
	);

	const panelStyle = useMemo(
		() => ({ perspective: 1000, willChange: reduceMotion ? undefined : ("transform, opacity" as const), ...(borderRadius !== undefined && { borderRadius }) }),
		[reduceMotion, borderRadius],
	);

	return (
		<m.div
			key="modal"
			className={modalShellClassName(size, position, scrollMode, className)}
			style={{ ...panelStyle, zIndex: panelZIndex }}
			initial={animationVariant.initial}
			onClick={(e) => e.stopPropagation()}
			exit={{ ...animationVariant.exit, transition: exitTransition }}
			animate={panelAnimate}
		>
			<div className={modalContentClassName(isSlidePosition, isChromelessClassName(className), scrollInside, hasDialogBody)}>{children}</div>

			<DialogPanelCloseButton
				isFullscreenSize={size === "fullscreen"}
				showCloseButton={showCloseButton}
				reduceMotion={reduceMotion}
				dismissible={dismissible}
			/>
		</m.div>
	);
}
