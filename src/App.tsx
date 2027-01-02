import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createHashRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import { LazyMotion, MotionConfig, domMax } from "motion/react";
import IntlProvider from "./utils/i18n/IntlProvider.tsx";
import { Suspense, useEffect, useState } from "react";
import { platformInfoOptions } from "./api/Platform/index.ts";
import { MEDIA_QUERIES } from "./components/ui/animated/overlay/shared/media-queries.ts";

import type { ReactNode } from "react";

const router = createHashRouter(TOTAL_APP_ROUTES);
// The page hears when the window is hidden or minimized (`desktop/page.rs`). Back in sight, only what is asked again and again
// anyway (the free space, a running job) is asked at once. A search or a tracker is never asked again by itself: what changes
// meanwhile arrives as events.
const queryClient = new QueryClient({
	defaultOptions: { queries: { refetchOnWindowFocus: (query) => query.observers.some((observer) => Boolean(observer.options.refetchInterval)) } },
});
// Read once, before the Splash draws: blur effects resolve `auto` from it (F112).
void queryClient.prefetchQuery(platformInfoOptions);

const REDUCED_MOTION = window.matchMedia(MEDIA_QUERIES.PREFERS_REDUCED_MOTION);

export default function App(): ReactNode {
	// State
	const [reduced, setReduced] = useState<boolean>(REDUCED_MOTION.matches);

	// Functions
	// Trap: a turn later, not at once. Motion hears of the change through a listener of its own, and React renders a `change` right
	// away, between the two listeners: a component that starts before Motion has heard reads the old setting.
	function followReducedMotion(): () => void {
		const follow = (): void => void window.setTimeout(() => setReduced(REDUCED_MOTION.matches));
		REDUCED_MOTION.addEventListener("change", follow);
		return (): void => REDUCED_MOTION.removeEventListener("change", follow);
	}

	// Effects
	useEffect(followReducedMotion, []);

	return (
		<QueryClientProvider client={queryClient}>
			<IntlProvider>
				<ThemeProvider>
					{/* `useReducedMotion` of Motion reads the setting of the system once, when a component starts. So a change of it
					    starts every component again. ponytail: what a page holds in its state is lost then (an open dialog, a step of
					    Setup). The way out is a hook of our own in the 135 files that read it. */}
					<MotionConfig key={String(reduced)} reducedMotion="user">
						<LazyMotion features={domMax}>
							<Suspense>
								<RouterProvider router={router} />
							</Suspense>
						</LazyMotion>
					</MotionConfig>
				</ThemeProvider>
			</IntlProvider>
		</QueryClientProvider>
	);
}
