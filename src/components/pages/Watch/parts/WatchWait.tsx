import { formatSpeed } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Waits } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * While nothing plays yet: that the video opens, or what a download still needs before it can begin (F120).
 *
 * @example
 * ```tsx
 * <WatchWait waits={{ waits: "start", fraction: 0.02, bps: 900_000, peers: 4 }} />
 * ```
 */
export default function WatchWait({ waits }: { waits: Waits | null }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const alone = waits?.waits === "start" && waits.peers === 0;

	return (
		<div data-watch-wait={waits?.waits ?? "open"} className="flex max-w-md flex-col items-center gap-2 px-6 text-center">
			<span className="flex items-center gap-3">
				<span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
				{t(waits ? `watch.waits.${waits.waits}` : "watch.opening")}
			</span>
			{waits && (
				<p className="m-0 text-[13px] text-pretty text-white/70 tabular-nums">
					{waits.waits === "check"
						? t("watch.waits.check.hint")
						: alone
							? t("watch.waits.alone")
							: t("watch.waits.numbers", { speed: formatSpeed(waits.bps), peers: waits.peers })}
				</p>
			)}
		</div>
	);
}
