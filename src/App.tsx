import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createHashRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import { LazyMotion, MotionConfig, domMax } from "motion/react";
import IntlProvider from "./utils/i18n/IntlProvider.tsx";
import { Suspense } from "react";
import { platformInfoOptions } from "./api/Platform/index.ts";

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

export default function App(): ReactNode {
	return (
		<QueryClientProvider client={queryClient}>
			<IntlProvider>
				<ThemeProvider>
					<MotionConfig reducedMotion="user">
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
