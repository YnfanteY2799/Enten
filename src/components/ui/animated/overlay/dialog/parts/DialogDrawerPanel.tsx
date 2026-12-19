import { resolveDrawerMobilePosition, type AnimationVariant } from "@/components/ui/animated/overlay/dialog/utils.ts";
import DialogPanelCloseButton from "@/components/ui/animated/overlay/dialog/parts/DialogPanelCloseButton.tsx";
import { useDialogPanelMotion } from "@/components/ui/animated/overlay/dialog/utils/useDialogPanelMotion";
import { useCallback, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import DialogDragHandle from "@/components/ui/animated/overlay/dialog/parts/DialogDragHandle.tsx";
import { m, useDragControls, type PanInfo } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { DialogPanelProps } from "@/components/ui/animated/overlay/dialog/utils/dialog-panel-types";

type DrawerSwipe = "expand" | "collapse" | null;

/** Top drawers expand downward, bottom drawers upward — mirror the offset/velocity so one threshold set covers both. */
function readDrawerSwipe(isTop: boolean, { offset, velocity }: PanInfo): DrawerSwipe {
	const direction = isTop ? 1 : -1;
	if (offset.y * direction > 50 || velocity.y * direction > 400) return "expand";
	if (offset.y * direction < -60 || velocity.y * direction < -400) return "collapse";
	return null;
}

function drawerBorderRadius(animation: AnimationVariant, isFullscreen: boolean, baseRadius: string): number | string | undefined {
	if (animation === "morph") return isFullscreen ? 0 : undefined;
	return isFullscreen ? 0 : baseRadius;
}

function drawerContentClassName(isSlidePosition: boolean, isTop: boolean, scrollInside: boolean, hasDialogBody: boolean): string {
	return cn(
		"flex min-h-0 flex-1 flex-col",
		isSlidePosition && "h-full",
		isTop ? "px-5 pt-5 pb-3" : "px-5 pt-1 pb-8",
		scrollInside && (hasDialogBody ? "overflow-hidden" : "scrollbar-thin overflow-y-auto overscroll-contain"),
		scrollInside && "touch-pan-y",
	);
}

function drawerShellClassName(isTop: boolean, scrollMode: false | "inside" | "outside", className: string | undefined): string {
	return cn(
		"pointer-events-auto absolute inset-x-0 flex w-full max-w-none flex-col bg-background outline-none",
		isTop ? "top-0 border-b border-border" : "bottom-0 border-t border-border",
		scrollMode === "inside" && "max-h-[92dvh] min-h-0",
		// Whole sheet scrolls together — header/footer move (HeroUI `outside` on a docked sheet).
		scrollMode === "outside" && "max-h-[92dvh] min-h-0 touch-pan-y scrollbar-thin overflow-y-auto overscroll-contain",
		"shadow-[0_-5px_40px_-10px_rgba(0,0,0,0.15)]",
		className,
	);
}

function drawerShellStyle(panelZIndex: number, isFullscreen: boolean, reduceMotion: boolean, borderRadius: number | string | undefined): CSSProperties {
	return {
		perspective: 1000,
		zIndex: panelZIndex,
		height: isFullscreen ? "100dvh" : "auto",
		maxHeight: isFullscreen ? "100dvh" : "92dvh",
		willChange: reduceMotion ? undefined : "transform, opacity",
		...(borderRadius !== undefined && { borderRadius }),
	};
}

/** @internal Mobile bottom/top sheet — drag to dismiss or snap fullscreen. */
export default function DialogDrawerPanel({
	onClose,
	children,
	className,
	panelZIndex,
	scrollMode,
	dismissible,
	animation,
	position,
	reduceMotion,
	showCloseButton,
	hasDialogBody,
}: DialogPanelProps): ReactNode {
	// State
	const [isDragging, setIsDragging] = useState<boolean>(false);
	const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

	// Hooks
	const dismissHintId = useId();
	const dragControls = useDragControls();
	const { effectiveAnimation, springConfig, exitTransition, animationVariant } = useDialogPanelMotion(animation, reduceMotion, true, position);

	// Constants
	const scrollInside = scrollMode === "inside";
	const isTop = resolveDrawerMobilePosition(position) === "top";
	const isSlidePosition = position === "left" || position === "right";
	const borderRadius = drawerBorderRadius(effectiveAnimation, isFullscreen, isTop ? "0 0 20px 20px" : "20px 20px 0 0");
	const contentInner = <div className={drawerContentClassName(isSlidePosition, isTop, scrollInside, hasDialogBody)}>{children}</div>;

	// Memoized Constants
	const drawerAnimate = useMemo(
		() => ({ ...animationVariant.animate, ...(borderRadius !== undefined && { borderRadius }), transition: springConfig }),
		[animationVariant.animate, borderRadius, springConfig],
	);

	// Memoized Functions
	const handleDragEnd = useCallback(
		(_: never, info: PanInfo): void => {
			setIsDragging(false);
			const swipe = readDrawerSwipe(isTop, info);
			if (swipe === "expand") setIsFullscreen(true);
			else if (swipe === "collapse") {
				if (isFullscreen) setIsFullscreen(false);
				else if (dismissible) onClose();
			}
		},
		[dismissible, isFullscreen, isTop, onClose],
	);

	return (
		<m.div
			key="drawer"
			dragListener={false}
			animate={drawerAnimate}
			onDragEnd={handleDragEnd}
			dragControls={dragControls}
			className={drawerShellClassName(isTop, scrollMode, className)}
			drag={reduceMotion ? false : "y"}
			initial={animationVariant.initial}
			onClick={(e) => e.stopPropagation()}
			onDragStart={() => setIsDragging(true)}
			dragConstraints={{ top: 0, bottom: 0 }}
			exit={{ ...animationVariant.exit, transition: exitTransition }}
			dragElastic={reduceMotion ? false : { top: isTop ? 0.12 : 0.02, bottom: isTop ? 0.02 : 0.12 }}
			style={drawerShellStyle(panelZIndex, isFullscreen, reduceMotion, borderRadius)}
		>
			{dismissible && (
				<span id={dismissHintId} className="sr-only">
					Drag quickly to dismiss, or press Escape to close.
				</span>
			)}

			<DialogPanelCloseButton showCloseButton={showCloseButton} dismissible={dismissible} isFullscreenSize={isFullscreen} reduceMotion={reduceMotion} />

			{isTop ? (
				<>
					{contentInner}
					<DialogDragHandle isDragging={isDragging} dragControls={dragControls} position="bottom" reduceMotion={reduceMotion} />
				</>
			) : (
				<>
					<DialogDragHandle isDragging={isDragging} dragControls={dragControls} position="top" reduceMotion={reduceMotion} />
					{contentInner}
				</>
			)}
		</m.div>
	);
}
