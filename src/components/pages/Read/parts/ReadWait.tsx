import { formatSpeed } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReaderWaits } from "@/api/Reader/index.ts";
import type { ReactNode } from "react";

/**
 * While nothing is open yet: that it opens, or what a download still needs before its first page (F120).
 *
 * @example
 * ```tsx
 * <ReadWait waits={{ waits: "start", fraction: 0.02, bps: 900_000, peers: 4 }} />
 * ```
 */
export default function ReadWait({ waits }: { waits: ReaderWaits | null }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-read-wait={waits?.waits ?? "open"} className="flex max-w-md flex-col items-center gap-2 px-6 text-center">
			<span className="flex items-center gap-3">
				<span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
				{t(waits?.waits === "start" ? "reader.waits.start" : waits ? "watch.waits.check" : "watch.opening")}
			</span>
			{waits && (
				<p className="m-0 text-[13px] text-pretty text-white/70 tabular-nums">
					{waits.waits === "check"
						? t("watch.waits.check.hint")
						: waits.peers === 0
							? t("watch.waits.alone")
							: t("watch.waits.numbers", { speed: formatSpeed(waits.bps), peers: waits.peers })}
				</p>
			)}
		</div>
	);
}
