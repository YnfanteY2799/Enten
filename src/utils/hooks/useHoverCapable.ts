import useMediaQuery from "./useMediaQuery.ts";

const HOVER_QUERY = "(hover: hover) and (pointer: fine)";

/**
 * True only on devices with a real hover (mouse / trackpad).
 *
 * Touch fires phantom `:hover` that sticks until tap-elsewhere — gate scale
 * lifts and magnetic pulls behind this. Shares the process `matchMedia` with
 * {@link useMediaQuery}.
 *
 * @example
 * ```ts
 * const hoverEnabled = animateOnHover && useHoverCapable();
 * ```
 */
export default function useHoverCapable(): boolean {
	return useMediaQuery(HOVER_QUERY);
}
