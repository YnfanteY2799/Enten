import { createContext, useContext } from "react";

/** Called whenever rows slide without a layout change, so the active marker can follow them in the same frame. */
export const NavGlideContext = createContext<() => void>((): void => {});

export function useNavGlide(): () => void {
	return useContext(NavGlideContext);
}
