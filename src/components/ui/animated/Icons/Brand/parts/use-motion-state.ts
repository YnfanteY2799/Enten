import { useMotionValueEvent, type MotionValue } from "motion/react";
import { useState } from "react";

/** React state that follows a motion value (re-renders only when it changes, e.g. a flag or a sword kind). */
export function useMotionState<T>(value: MotionValue<T>): T {
	const [current, setCurrent] = useState(() => value.get());
	useMotionValueEvent(value, "change", setCurrent);
	return current;
}
