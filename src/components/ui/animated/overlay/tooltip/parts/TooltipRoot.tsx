import { useOptionalTooltip, type TooltipProviderProps } from "./utils.ts";
import TooltipProvider from "./TooltipProvider.tsx";
import TooltipGroup from "./TooltipGroup.tsx";

import type { ReactNode } from "react";

export type TooltipRootProps = TooltipProviderProps & { className?: string };

/**
 * Local cluster helper: provides a Provider when needed, and dismisses the tip
 * when the pointer leaves the group. Prefer `Provider` when triggers are scattered.
 *
 * @example
 * ```tsx
 * <Tooltip.Root delay={200} side="bottom" showArrow>
 *   <nav className="flex gap-1">
 *     <Tooltip.Trigger label="Home"><Button>Home</Button></Tooltip.Trigger>
 *   </nav>
 * </Tooltip.Root>
 * ```
 */
export default function TooltipRoot(props: TooltipRootProps): ReactNode {
	// Props
	const {
		children,
		className,
		delay,
		closeDelay,
		skipDelay,
		side,
		align,
		sideOffset,
		showArrow,
		tipClassName,
		preset,
		hoverBridge,
		portalContainer,
		zIndex,
		followCursor,
		open,
		defaultOpen,
		onOpenChange,
	} = props;

	// Hooks
	const existing = useOptionalTooltip();

	return existing ? (
		<TooltipGroup className={className}>{children}</TooltipGroup>
	) : (
		<TooltipProvider
			delay={delay}
			closeDelay={closeDelay}
			skipDelay={skipDelay}
			side={side}
			align={align}
			sideOffset={sideOffset}
			showArrow={showArrow}
			tipClassName={tipClassName}
			preset={preset}
			hoverBridge={hoverBridge}
			portalContainer={portalContainer}
			zIndex={zIndex}
			followCursor={followCursor}
			open={open}
			defaultOpen={defaultOpen}
			onOpenChange={onOpenChange}
		>
			<TooltipGroup className={className}>{children}</TooltipGroup>
		</TooltipProvider>
	);
}
