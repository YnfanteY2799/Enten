import {
	flip,
	shift,
	autoUpdate,
	useFloating,
	useClientPoint,
	useInteractions,
	arrow as floatingArrow,
	offset as floatingOffset,
	type Placement,
	type FloatingContext,
	type UseFloatingReturn,
} from "@floating-ui/react";

import type { CSSProperties, RefObject } from "react";

type FollowAxis = false | "x" | "y" | "both";

type UseTooltipFloatingOptions = {
	isExiting: boolean;
	showArrow: boolean;
	placement: Placement;
	active: string | null;
	followAxis: FollowAxis;
	sideOffsetRef: RefObject<number>;
	arrowRef: RefObject<SVGSVGElement | null>;
};

type UseTooltipFloatingResult = {
	refs: UseFloatingReturn["refs"];
	floatingStyles: CSSProperties;
	context: FloatingContext;
	update: () => void;
	isPositioned: boolean;
	resolvedPlacement: Placement;
	getFloatingProps: ReturnType<typeof useInteractions>["getFloatingProps"];
};

/** Floating UI positioning for the single tip, plus optional cursor tracking while a tip is active. */
export function useTooltipFloating({
	active,
	isExiting,
	placement,
	showArrow,
	followAxis,
	arrowRef,
	sideOffsetRef,
}: UseTooltipFloatingOptions): UseTooltipFloatingResult {
	const {
		refs,
		floatingStyles,
		context,
		update,
		isPositioned,
		placement: resolvedPlacement,
	} = useFloating({
		open: active !== null || isExiting,
		whileElementsMounted: autoUpdate,
		placement,
		transform: false,
		middleware: [
			floatingOffset(() => sideOffsetRef.current),
			flip(),
			shift({ padding: 8 }),
			...(showArrow ? [floatingArrow({ element: arrowRef, padding: 6 })] : []),
		],
	});

	const clientPoint = useClientPoint(context, {
		enabled: followAxis !== false && active !== null,
		axis: followAxis === false ? "both" : followAxis,
	});
	const { getFloatingProps } = useInteractions(followAxis !== false ? [clientPoint] : []);

	return { refs, floatingStyles, context, update, isPositioned, resolvedPlacement, getFloatingProps };
}
