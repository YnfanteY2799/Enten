import { useCallback, useState } from "react";

interface CommonControlledStateProps<T> {
	value?: T;
	defaultValue?: T;
}

/**
 * Controlled / uncontrolled value with a single setter.
 *
 * When `value` is defined the hook is **controlled** — it returns that prop and
 * never copies it into local state. `setState` only calls `onChange`; if the
 * parent ignores the callback, the displayed value stays at `value`.
 *
 * When `value` is omitted the hook is **uncontrolled** and owns `defaultValue`.
 *
 * @example
 * ```ts
 * const [open, setOpen] = useControlledState({ defaultValue: false });
 * const [checked, setChecked] = useControlledState({
 *   value: checkedProp,
 *   defaultValue: false,
 *   onChange: onCheckedChange,
 * });
 * ```
 */
export default function useControlledState<T, Rest extends Array<unknown> = []>({
	value,
	onChange,
	defaultValue,
}: CommonControlledStateProps<T> & {
	onChange?: (value: T, ...args: Rest) => void;
}): readonly [T, (next: T, ...args: Rest) => void] {
	// State
	const [uncontrolled, setUncontrolled] = useState<T>(value !== undefined ? value : (defaultValue as T));

	// Constants
	const isControlled = value !== undefined;
	const state = isControlled ? value : uncontrolled;

	// Memoized Functions
	const setState = useCallback(
		(next: T, ...args: Rest): void => {
			if (!isControlled) setUncontrolled(next);
			onChange?.(next, ...args);
		},
		[isControlled, onChange],
	);

	return [state, setState] as const;
}
