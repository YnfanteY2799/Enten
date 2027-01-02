import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { CALM_STEPS } from "@/utils/functions/calmBeat.ts";

import type { ReactNode } from "react";

export default function HistoryPage(): ReactNode {
	return <AsciiSharks variant="medium" decorations="full" grabbable interactive fps={CALM_STEPS} />;
}
