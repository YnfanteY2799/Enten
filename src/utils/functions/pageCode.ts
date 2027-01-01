import { isValidElement, lazy, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";

type PageLoad = () => Promise<{ default: ComponentType }>;

/** What a route carries in its `handle`: how to fetch the code of its page. */
type PageHandle = { preload: PageLoad };

/** The loader of each page, by the component `lazyPage` made for it. */
const LOADS = new Map<unknown, PageLoad>();

/**
 * A page whose code is fetched when it is first needed, like `lazy`, and that can also be fetched before it is drawn.
 *
 * Why: a page is drawn only after the one before it has faded out. With `lazy` alone its code is asked for at that moment, so the
 * first visit waits for the fade and then for the code. `PageTransition` asks for it as soon as the address changes instead.
 *
 * @example
 * ```tsx
 * const LibraryPage = lazyPage(() => import("./Library/index.tsx"));
 * const route = { path: "/Library", element: <LibraryPage />, handle: pageHandle(<LibraryPage />) };
 * ```
 */
export function lazyPage(load: PageLoad): LazyExoticComponent<ComponentType> {
	const Page = lazy(load);
	LOADS.set(Page, load);
	return Page;
}

/** The `handle` of a route whose element is a `lazyPage`. `undefined` for any other element. */
export function pageHandle(element: ReactNode): PageHandle | undefined {
	const load = isValidElement(element) ? LOADS.get(element.type) : undefined;
	return load && { preload: load };
}

/**
 * Fetches the code of a route's page, from the `handle` of a match. A second call costs nothing: the module is already there or on its way.
 * A fetch that fails is left to the page itself, which shows the error when it is drawn.
 *
 * @example
 * ```ts
 * for (const { handle } of useMatches()) preloadPage(handle);
 * ```
 */
export function preloadPage(handle: unknown): void {
	if (typeof handle !== "object" || handle === null || !("preload" in handle) || typeof handle.preload !== "function") return;
	const loading: unknown = handle.preload();
	if (loading instanceof Promise) loading.catch((): void => {});
}
