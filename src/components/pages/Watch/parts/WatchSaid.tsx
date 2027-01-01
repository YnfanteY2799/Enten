import { FastForwardIcon } from "@phosphor-icons/react";

import type { Hold } from "../utils/useHold.ts";
import type { ReactNode } from "react";

/**
 * At the top for a moment: how fast it goes while it is held, or what a key changed.
 *
 * @example
 * ```tsx
 * <WatchSaid said={said} hold={hold} />
 * ```
 */
export default function WatchSaid({ said, hold }: { said: string | null; hold: Hold }): ReactNode {
	return (
		<div role="status" className="pointer-events-none absolute inset-x-4 top-20 z-10 flex justify-center">
			{(hold.on || said) && (
				<p data-watch-said className="m-0 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-black/80 px-4 py-1.5 text-[14px] font-semibold tabular-nums">
					{hold.on && <FastForwardIcon aria-hidden weight="fill" className="size-4" />}
					{hold.on ? `${String(hold.rate)}×` : said}
				</p>
			)}
		</div>
	);
}
