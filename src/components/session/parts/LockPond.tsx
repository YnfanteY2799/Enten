import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";

import type { ReactNode } from "react";

/**
 * The pond behind the lock screen.
 *
 * Why its own file: the pond is a large piece of code, and the lock screen is part of the shell. Imported there, the pond was read at
 * every start, also by someone who never locks. `LockScreen` fetches this file the first time it opens.
 *
 * @example
 * ```tsx
 * <Suspense fallback={null}>
 * 	<LockPond reduce={false} />
 * </Suspense>
 * ```
 */
export default function LockPond({ reduce }: { reduce: boolean }): ReactNode {
	return (
		<AsciiSharks
			grabbable={true}
			appColors={false}
			easterEgg={false}
			colorScheme="dark"
			interactive={false}
			safeArea={DEFAULT_SAFE}
			decorations="medium"
			background="#07090e"
			className="size-full"
			variant="progressive"
			introAnimation={!reduce}
			paused={reduce}
			backdrop="xl"
		/>
	);
}
