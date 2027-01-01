import { useEffect, useRef, useState } from "react";

/**
 * What a key changed, for a moment at the top: it covers no button.
 *
 * @example
 * ```ts
 * const { said, say } = useSaid();
 * say(t("watch.speed.now", { rate: 1.5 }));
 * ```
 */
export default function useSaid(): { said: string | null; say: (text: string) => void } {
	// Refs
	const saidRef = useRef<number | null>(null);

	// State
	const [said, setSaid] = useState<string | null>(null);

	// Functions
	function say(text: string): void {
		setSaid(text);
		if (saidRef.current !== null) window.clearTimeout(saidRef.current);
		saidRef.current = window.setTimeout(() => setSaid(null), 1600);
	}

	// Effects
	useEffect(() => {
		return (): void => {
			if (saidRef.current !== null) window.clearTimeout(saidRef.current);
		};
	}, []);

	return { said, say };
}
