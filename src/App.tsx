import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createHashRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import IntlProvider from "./utils/i18n/IntlProvider.tsx";
import { Suspense } from "react";

import type { ReactNode } from "react";

const router = createHashRouter(TOTAL_APP_ROUTES);
const queryClient = new QueryClient();

export default function App(): ReactNode {
	return (
		<QueryClientProvider client={queryClient}>
			<IntlProvider>
				<ThemeProvider>
					<Suspense>
						<RouterProvider router={router} />
					</Suspense>
				</ThemeProvider>
			</IntlProvider>
		</QueryClientProvider>
	);
}
