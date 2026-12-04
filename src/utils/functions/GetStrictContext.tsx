import { createContext, useContext, type JSX, type ReactNode } from "react";

export type StrictContextTuple<T> = readonly [(props: StrictContextProviderProps<T>) => JSX.Element, StrictContextHook<T>, StrictContextOptionalHook<T>];
export type StrictContextProviderProps<T> = { children?: ReactNode; value: T };
export type StrictContextOptionalHook<T> = () => T | undefined;
export type StrictContextHook<T> = () => T;

/**
 * Creates a **strict** React context pair: a `Provider` component and a companion hook.
 *
 * Unlike `useContext`, the returned hook **throws** when called outside a matching
 * `Provider`. That prevents silent bugs from reading `undefined` context values.
 *
 * @typeParam T - Shape of the value shared between the Provider and the hook.
 * @param name - Optional label included in the thrown error (defaults to `"a Provider"`).
 * @returns A readonly tuple `[Provider, useContextHook]`:
 * - **`Provider`** — renders `Context.Provider` with a required `value: T`.
 * - **`useContextHook`** — returns `T`, or throws if no ancestor Provider exists.
 *
 * @example
 * ```tsx
 * type TabsContext = {
 *   activeValue: string;
 *   setActiveValue: (value: string) => void;
 * };
 *
 * const [TabsProvider, useTabs] = getStrictContext<TabsContext>("Tabs");
 *
 * function TabsRoot({ children }: { children: ReactNode }) {
 *   const [activeValue, setActiveValue] = useState<string>("overview");
 *   return <TabsProvider value={{ activeValue, setActiveValue }}>{children}</TabsProvider>;
 * }
 *
 * function TabsPanel() {
 *   const { activeValue } = useTabs(); // safe — throws if TabsProvider is missing
 *   return <div>{activeValue}</div>;
 * }
 * ```
 */
export default function getStrictContext<T>(name?: string): StrictContextTuple<T> {
	const Context = createContext<T | undefined>(undefined);

	function Provider({ value, children }: StrictContextProviderProps<T>) {
		return <Context.Provider value={value}>{children}</Context.Provider>;
	}

	function useSafeContext(): T {
		const ctx = useContext(Context);
		if (ctx === undefined) throw new Error(`useContext must be used within ${name ?? "a Provider"}`);
		return ctx;
	}

	function useOptionalContext(): T | undefined {
		return useContext(Context);
	}

	return [Provider, useSafeContext, useOptionalContext] as const;
}
