import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { CALM_STEPS } from "@/utils/functions/calmBeat.ts";

import type { ReactNode } from "react";

/**
 * Stands in for a page the sidebar names and Enten does not have yet, so that opening it keeps the rest of the app.
 *
 * @example
 * ```tsx
 * { path: "*", element: <SoonPage /> }
 * ```
 */
export default function SoonPage(): ReactNode {
	return <AsciiSharks variant="medium" decorations="full" grabbable interactive fps={CALM_STEPS} />;
}
