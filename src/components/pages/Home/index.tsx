import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";

import type { ReactNode } from "react";

export default function HomePage(): ReactNode {
	return <AsciiSharks variant="progressive" decorations="full" grabbable interactive />;
}
