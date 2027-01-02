import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { setResting } from "@/utils/functions/rest.ts";
import { CALM_STEPS } from "@/utils/functions/calmBeat.ts";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import type { ReactNode } from "react";

/** A locked Enten that nobody touches for this long holds its pond still, and the page under it. */
const STILL_AFTER_MS = 60_000;

const SIGNS_OF_SOMEBODY = ["pointermove", "pointerdown", "wheel", "keydown"] as const;

/**
 * The pond behind the lock screen.
 *
 * Why its own file: the pond is a large piece of code, and the lock screen is part of the shell. Imported there, the pond was read at
 * every start, also by someone who never locks. `LockScreen` fetches this file the first time it opens.
 * Trap: it holds still after a minute without a key or the pointer, and keeps its last picture. So does the page under the lock
 * screen, which nobody can see. Enten can stay locked for hours, and the two cost a whole processor core while they move. Never on
 * the Watch page, as in `GamingRest`.
 *
 * @example
 * ```tsx
 * <Suspense fallback={null}>
 * 	<LockPond reduce={false} />
 * </Suspense>
 * ```
 */
export default function LockPond({ reduce }: { reduce: boolean }): ReactNode {
	// State
	const [still, setStill] = useState<boolean>(false);

	// Hooks
	const watching = useLocation().pathname.startsWith("/Watch");

	// Functions
	function holdStillWhenAlone(): () => void {
		let timer = 0;

		function somebody(): void {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => setStill(true), STILL_AFTER_MS);
			setStill(false);
		}

		somebody();
		for (const sign of SIGNS_OF_SOMEBODY) window.addEventListener(sign, somebody, { passive: true });
		return (): void => {
			for (const sign of SIGNS_OF_SOMEBODY) window.removeEventListener(sign, somebody);
			window.clearTimeout(timer);
		};
	}

	function restWhileStill(): (() => void) | undefined {
		if (!still || watching) return;
		setResting(true, "lock");
		return (): void => setResting(false, "lock");
	}

	// Effects
	useEffect(holdStillWhenAlone, []);
	useEffect(restWhileStill, [still, watching]);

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
			paused={reduce || still}
			fps={CALM_STEPS}
			backdrop="xl"
		/>
	);
}
