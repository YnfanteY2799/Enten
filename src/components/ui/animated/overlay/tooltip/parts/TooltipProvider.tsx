import { useTooltipController } from "@/components/ui/animated/overlay/tooltip/parts/useTooltipController.ts";
import TooltipFloating from "@/components/ui/animated/overlay/tooltip/parts/TooltipFloating.tsx";
import { TooltipContext } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";

import type { TooltipProviderProps } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import type { ReactNode } from "react";

/**
 * Global registry + shared morphing tip. Triggers anywhere under this provider
 * can register; Floating UI places the tip (flip / shift / arrow) while labels morph.
 *
 * First open pays `delay`; hops and reopens within `skipDelay` after close are instant.
 * Real dismiss plays exit; a sibling hop mid-exit cancels it and morphs instead of flashing.
 *
 * @example
 * ```tsx
 * <Tooltip.Provider delay={200} skipDelay={300} side="top" showArrow preset="pop">
 *   <HeaderActions />
 *   <SidebarActions />
 * </Tooltip.Provider>
 * ```
 */
export default function TooltipProvider(props: TooltipProviderProps): ReactNode {
	const { children } = props;
	const controller = useTooltipController(props);

	return (
		<TooltipContext.Provider value={controller.contextValue}>
			{children}
			<TooltipFloating
				entries={controller.entries}
				setLabelEl={controller.setLabelEl}
				portalContainer={controller.portalContainer}
				zIndex={controller.zIndex}
				tipClassName={controller.tipClassName}
				showArrow={controller.showArrow}
				hoverBridge={controller.hoverBridge}
				sideOffset={controller.sideOffset}
				active={controller.active}
				exitId={controller.exitId}
				isExiting={controller.isExiting}
				isEntering={controller.isEntering}
				setIsEntering={controller.setIsEntering}
				activeAlign={controller.activeAlign}
				morph={controller.morph}
				followAxis={controller.followAxis}
				liveEntry={controller.liveEntry}
				refs={controller.refs}
				floatingStyles={controller.floatingStyles}
				context={controller.context}
				isPositioned={controller.isPositioned}
				resolvedPlacement={controller.resolvedPlacement}
				getFloatingProps={controller.getFloatingProps}
				arrowRef={controller.arrowRef}
				motion={controller.motion}
				finishExit={controller.finishExit}
				cancelHide={controller.cancelHide}
				scheduleHide={controller.scheduleHide}
				handleTipBlurCapture={controller.handleTipBlurCapture}
				isExitingRef={controller.isExitingRef}
			/>
		</TooltipContext.Provider>
	);
}
