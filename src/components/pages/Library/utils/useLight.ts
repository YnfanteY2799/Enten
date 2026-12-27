import { useEffect, useState } from "react";
import { lightOf } from "./ink.ts";

/**
 * How light each cell of a picture is. `undefined` while it is read, `null` when it cannot be. The last picture stays until the next is ready.
 *
 * @example
 * ```ts
 * const light = useLight(inView ? item.cover : null, cols, rows);
 * ```
 */
export default function useLight(src: string | null, cols: number, rows: number, focus?: number): Uint8Array | null | undefined {
	// State
	const [light, setLight] = useState<{ cells: number; value: Uint8Array | null } | undefined>(undefined);

	// Effects
	useEffect(() => {
		if (src === null || cols < 2 || rows < 2) return undefined;
		let gone = false;
		void lightOf({ src, cols, rows, focus }).then((value) => {
			if (!gone) setLight({ cells: cols * rows, value });
		});
		return (): void => {
			gone = true;
		};
	}, [src, cols, rows, focus]);

	return light && (light.value === null || light.cells === cols * rows) ? light.value : undefined;
}
