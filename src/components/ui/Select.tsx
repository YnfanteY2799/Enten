import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type SelectProps<T extends string> = {
	/** `null` shows `empty`. */
	value: T | null;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
	/** The choice above the options, for `null`. Without `onPick` it is only a prompt: nobody can go back to it. */
	empty?: { label: string; onPick?: () => void };
	/** Leave it out inside a `<label>` that already names it. */
	ariaLabel?: string;
	disabled?: boolean;
	/** Someone is about to open it: the time to fill in options that are too many to have ready. */
	onNear?: () => void;
	/** `md` is as tall as the round buttons it stands beside. */
	size?: "sm" | "md";
	className?: string;
};

/**
 * The app's drop-down list: the system's own `<select>`, dressed like the other compact fields.
 *
 * Trap: over artwork (Search) give it a background through `className`; its own is nearly clear.
 *
 * @example
 * ```tsx
 * <Select ariaLabel="Sort" value={sort} options={[{ value: "name", label: "Name" }]} onChange={setSort} />
 * <Select value={adapter} empty={{ label: "Any adapter", onPick: () => setAdapter(null) }} options={adapters} onChange={setAdapter} />
 * ```
 */
export default function Select<T extends string>(props: SelectProps<T>): ReactNode {
	// Props
	const { value, options, onChange, empty, ariaLabel, onNear, disabled = false, size = "sm", className } = props;

	// Functions
	function pick(next: string): void {
		const option = options.find((candidate) => candidate.value === next);
		if (option) onChange(option.value);
		else empty?.onPick?.();
	}

	return (
		<select
			disabled={disabled}
			value={value ?? ""}
			onFocus={onNear}
			aria-label={ariaLabel}
			onPointerEnter={onNear}
			onChange={(event): void => pick(event.target.value)}
			className={cn(FIELD_CLASS, "cursor-pointer disabled:cursor-default", size === "md" && "h-10 text-[14px] font-medium", className)}
		>
			{empty && (value === null || empty.onPick) && (
				<option value="" disabled={!empty.onPick}>
					{empty.label}
				</option>
			)}
			{options.map((option) => (
				<option key={option.value} value={option.value}>
					{option.label}
				</option>
			))}
		</select>
	);
}
