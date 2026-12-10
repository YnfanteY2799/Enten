/**
 * True when a key event comes from a text field. Ctrl/⌘+B means "bold" there,
 * so the sidebar shortcut leaves it alone (RC-12 does the same).
 */
export function isTypingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}
