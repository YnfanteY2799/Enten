import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import MainAppProvider from "@/components/providers/MainAppProvider.tsx";

import type { ReactNode } from "react";

export default function HomePage(): ReactNode {
	return (
		<MainAppProvider>
			<AsciiSharks variant="medium" decorations="full" grabbable interactive />
		</MainAppProvider>
	);
}
