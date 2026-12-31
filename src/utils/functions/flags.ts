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

/**
 * One of a few words that is kept on this device only, such as how a list is shown. What is not one of `known` counts as nothing.
 *
 * @example
 * ```ts
 * const [view, setView] = useState(() => readChoice("enten.series.view.anime", ["cards", "list"], "cards"));
 * ```
 */
export function readChoice<T extends string>(key: string, known: ReadonlyArray<T>, usual: T): T {
	try {
		const kept = window.localStorage.getItem(key);
		return known.find((one) => one === kept) ?? usual;
	} catch {
		return usual;
	}
}

/**
 * A list of ids that is kept on this device only, such as the sources to ask. Empty until it is written.
 *
 * @example
 * ```ts
 * const [only, setOnly] = useState(() => readIds("enten.series.sources.anime"));
 * ```
 */
export function readIds(key: string): Array<string> {
	try {
		return (window.localStorage.getItem(key) ?? "").split(",").filter(Boolean);
	} catch {
		return [];
	}
}

export function writeIds(key: string, ids: ReadonlyArray<string>): void {
	writeChoice(key, ids.join(","));
}

export function writeChoice(key: string, value: string): void {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// As above: it is kept for this visit.
	}
}
