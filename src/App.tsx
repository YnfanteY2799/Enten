import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createBrowserRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";

import type { ReactNode } from "react";

const router = createBrowserRouter(TOTAL_APP_ROUTES);

export default function App(): ReactNode {
	return (
		<ThemeProvider>
			<RouterProvider router={router} />
		</ThemeProvider>
	);
}
