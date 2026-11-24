import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createBrowserRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import "./App.css";

import type { ReactNode } from "react";

export default function App(): ReactNode {
	const router = createBrowserRouter(TOTAL_APP_ROUTES);

	return (
		<ThemeProvider>
			<RouterProvider router={router} />
		</ThemeProvider>
	);
}
