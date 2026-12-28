/**
 * A yes or no that is kept on this device only, such as a card that is folded. `false` until it is written.
 *
 * @example
 * ```ts
 * const [folded, setFolded] = useState(() => readFlag("enten.search.folded.plan"));
 * ```
 */
export function readFlag(key: string): boolean {
	try {
		return window.localStorage.getItem(key) === "1";
	} catch {
		return false;
	}
}

export function writeFlag(key: string, on: boolean): void {
	try {
		if (on) window.localStorage.setItem(key, "1");
		else window.localStorage.removeItem(key);
	} catch {
		// A webview with storage turned off still keeps it for this visit.
	}
}
