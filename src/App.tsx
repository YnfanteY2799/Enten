import ThemeProvider from "./components/providers/ThemeProvider.tsx";
import { RouterProvider, createBrowserRouter } from "react-router";
import { TOTAL_APP_ROUTES } from "./components/pages/index.tsx";
import "./App.css";

import type { ReactNode } from "react";

/**
 * Demo shell: greets via Rust and shows the reply.
 *
 * Requests notification permission on mount so the Rust `greet` toast can show
 * (required on Android 13+; harmless on desktop when already allowed).
 *
 * @example
 * ```tsx
 * <App />
 * ```
 */
export default function App(): ReactNode {
	const router = createBrowserRouter(TOTAL_APP_ROUTES);

	return (
		<ThemeProvider>
			<RouterProvider router={router} />
		</ThemeProvider>
	);
}
