/**
 * Where a series lives. With `unit`, that episode or chapter is picked and its releases show.
 *
 * @example
 * ```ts
 * seriesPath(5); // "/Series/5"
 * seriesPath(5, 12); // "/Series/5?u=12"
 * ```
 */
export function seriesPath(id: number, unit?: number): string {
	return `/Series/${String(id)}${unit === undefined ? "" : `?u=${String(unit)}`}`;
}
