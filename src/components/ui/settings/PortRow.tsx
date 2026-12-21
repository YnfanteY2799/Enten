import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import SettingRow from "./SettingRow.tsx";

/** Below this the system keeps ports for itself. */
const LOWEST = 1024;
const HIGHEST = 65535;

type PortRowProps = {
	title: string;
	hint?: ReactNode;
	/** `null` is any free port. */
	value: number | null;
	/** What the empty field says. */
	anyLabel: string;
	disabled?: boolean;
	onChange: (port: number | null) => void;
};

/** A whole number in range, `null` for an empty field, `undefined` for anything else. */
function parsePort(raw: string): number | null | undefined {
	const text = raw.trim();
	if (text === "") return null;
	const port = Number(text);
	return Number.isInteger(port) && port >= LOWEST && port <= HIGHEST ? port : undefined;
}

/**
 * The incoming port: a number from 1024 to 65535, or empty for any free one.
 *
 * Trap: typing commits on blur or Enter. Anything out of range puts the saved value back, so a half-typed port never restarts the session.
 *
 * @example
 * ```tsx
 * <PortRow title="Incoming port" anyLabel="Any" value={downloads.port} onChange={(port) => patch({ port })} />
 * ```
 */
export default function PortRow({ title, hint, value, anyLabel, disabled = false, onChange }: PortRowProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Functions
	function commit(): void {
		if (draft === null) return;
		const next = parsePort(draft);
		setDraft(null);
		if (next !== undefined && next !== value) onChange(next);
	}

	return (
		<SettingRow title={title} hint={hint}>
			<input
				type="text"
				maxLength={5}
				disabled={disabled}
				aria-label={title}
				inputMode="numeric"
				placeholder={anyLabel}
				value={draft ?? (value === null ? "" : String(value))}
				className={cn(FIELD_CLASS, "w-24 text-center tabular-nums")}
				onBlur={commit}
				onChange={(event): void => setDraft(event.target.value.replace(/\D/g, ""))}
				onKeyDown={(event): void => {
					if (event.key === "Enter") commit();
					if (event.key === "Escape") setDraft(null);
				}}
			/>
		</SettingRow>
	);
}
