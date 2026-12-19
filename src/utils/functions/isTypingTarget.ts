/**
 * True when a key event comes from a text field (input, textarea, or contenteditable).
 * Window-level shortcuts must leave those keys alone.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}
