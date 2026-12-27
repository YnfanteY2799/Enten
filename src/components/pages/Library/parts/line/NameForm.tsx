import { SHELF_NAME_MAX } from "../../utils/choices.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { LINK } from "./classes.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";

type NameFormProps = {
	/** Already in the field, and selected. */
	first: string;
	/** What the field is, for screen readers. */
	label: string;
	action: string;
	onSave: (name: string) => void;
	onClose: () => void;
};

/**
 * A name for one of your own shelves, on the line. Enter saves it, Esc does not.
 *
 * @example
 * ```tsx
 * <NameForm first="Drama, short" label="Name of the shelf" action="Keep" onSave={keep} onClose={close} />
 * ```
 */
export default function NameForm({ first, label, action, onSave, onClose }: NameFormProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);

	// State
	const [name, setName] = useState<string>(first.slice(0, SHELF_NAME_MAX));

	// Effects
	useEffect(() => inputRef.current?.select(), []);

	return (
		<form
			data-shelf-name
			className="flex items-center gap-2.5"
			onSubmit={(event): void => {
				event.preventDefault();
				if (name.trim() === "") return;
				onSave(name.trim());
				onClose();
			}}
			onKeyDown={(event): void => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				onClose();
			}}
		>
			<input
				type="text"
				value={name}
				ref={inputRef}
				autoComplete="off"
				aria-label={label}
				maxLength={SHELF_NAME_MAX}
				onChange={(event): void => setName(event.target.value)}
				className={cn(FOCUS_RING, "h-8 w-56 rounded-full border border-border/70 bg-foreground/3 px-3.5 text-[13px] font-medium")}
			/>
			<button type="submit" disabled={name.trim() === ""} className={LINK}>
				{action}
			</button>
		</form>
	);
}
