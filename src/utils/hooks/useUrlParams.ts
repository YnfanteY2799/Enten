import { useSearchParams } from "react-router";
import { useCallback } from "react";

/** New values by name, where `null` removes the parameter; or a function that edits them in place. */
export type UrlParamsPatch = Record<string, string | null> | ((params: URLSearchParams) => void);

export type PatchParams = (patch: UrlParamsPatch, options?: { push?: boolean }) => void;

/**
 * The page's URL parameters and a setter that changes only the ones it is given. Without `push` there is no new history entry: with it, Back
 * takes the change away.
 *
 * Trap: two patches in the same tick do not add up, the second starts from the same URL as the first. Send them as one.
 *
 * @example
 * ```ts
 * const [params, patchParams] = useUrlParams();
 * patchParams({ tab: "queued", t: null });
 * patchParams({ genre: "Drama" }, { push: true });
 * ```
 */
export default function useUrlParams(): [URLSearchParams, PatchParams] {
	// Hooks
	const [params, setParams] = useSearchParams();

	// Memoized Functions
	const patchParams = useCallback(
		(patch: UrlParamsPatch, { push = false } = {}): void => {
			setParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (typeof patch === "function") patch(next);
					else
						for (const [name, value] of Object.entries(patch)) {
							if (value === null) next.delete(name);
							else next.set(name, value);
						}
					return next;
				},
				{ replace: !push },
			);
		},
		[setParams],
	);

	return [params, patchParams];
}
