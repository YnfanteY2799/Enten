import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createBrowserRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import { Suspense } from "react";

import type { ReactNode } from "react";

const router = createBrowserRouter(TOTAL_APP_ROUTES);

export default function App(): ReactNode {
	return (
		<ThemeProvider>
			<Suspense fallback={null}>
				<RouterProvider router={router} />
			</Suspense>
		</ThemeProvider>
	);
}
