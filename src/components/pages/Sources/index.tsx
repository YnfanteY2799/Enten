import MainAppProvider from "@/components/providers/MainAppProvider/index.tsx";
import SourcesScreen from "./parts/SourcesScreen.tsx";

import type { ReactNode } from "react";

/**
 * Sources page: where releases come from. Installed, available and repository sources, plus how Search asks them.
 *
 * Trap: block 1 of RC-13 is the shell only. Every count and name comes from `utils/sourcesPlaceholders.ts`, and nothing calls the Rust side yet.
 *
 * @example
 * ```tsx
 * <Route path="/Sources" element={<SourcesPage />} />
 * ```
 */
export default function SourcesPage(): ReactNode {
	return (
		<MainAppProvider>
			<SourcesScreen />
		</MainAppProvider>
	);
}
