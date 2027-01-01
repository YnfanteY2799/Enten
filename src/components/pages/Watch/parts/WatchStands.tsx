import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { WatchState } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * The video stands still, because what comes next of its download is not here yet (F120).
 *
 * @example
 * ```tsx
 * <WatchStands stage={state.arriving.stage} />
 * ```
 */
export default function WatchStands({ stage }: { stage: NonNullable<WatchState["arriving"]>["stage"] }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
			<p data-watch-stands className="m-0 inline-flex min-h-10 items-center gap-3 rounded-full bg-black/80 px-5 py-2 text-[14px] font-medium">
				<span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
				{t(stage === "paused" ? "watch.arriving.stands.paused" : "watch.arriving.stands")}
			</p>
		</div>
	);
}
