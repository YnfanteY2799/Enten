import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import MainAppProvider from "@/components/providers/MainAppProvider/index.tsx";

import type { ReactNode } from "react";

export default function HomePage(): ReactNode {
	return (
		<MainAppProvider>
			<AsciiSharks variant="progressive" decorations="full" grabbable interactive />
		</MainAppProvider>
	);
}
