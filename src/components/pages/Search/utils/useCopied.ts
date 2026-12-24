import { useEffect, useState } from "react";

/** How long a copy button says that it copied. */
const COPIED_MS = 1600;

/**
 * Copies a text, and says so for a moment.
 *
 * @example
 * ```tsx
 * const [copied, copy] = useCopied();
 * <button type="button" onClick={(): void => void copy(magnet)}>{copied ? <CheckIcon /> : <CopyIcon />}</button>
 * ```
 */
export default function useCopied(): [copied: boolean, copy: (text: string) => Promise<void>] {
	// State
	const [copied, setCopied] = useState(false);

	// Effects
	useEffect(() => {
		if (!copied) return;
		const id = window.setTimeout((): void => setCopied(false), COPIED_MS);
		return (): void => window.clearTimeout(id);
	}, [copied]);

	// Functions
	async function copy(text: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
		} catch {
			/* the clipboard can refuse; nothing to undo */
		}
	}

	return [copied, copy];
}
