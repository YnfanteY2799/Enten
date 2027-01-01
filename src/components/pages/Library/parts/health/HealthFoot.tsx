import { Close, Footer } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type useHealth from "../../utils/useHealth.ts";
import type { ReactNode } from "react";

type HealthFootProps = Pick<ReturnType<typeof useHealth>, "groups" | "showsFine" | "marked" | "busy" | "said" | "bin" | "callFine">;

const PILL = "h-9 rounded-full px-4 text-[13px] tabular-nums";

/**
 * The foot of *Check files*: what happened to the last ones, and what to do with the files that are marked.
 *
 * @example
 * ```tsx
 * <HealthFoot {...health} />
 * ```
 */
export default function HealthFoot({ groups, showsFine, marked, busy, said, bin, callFine }: HealthFootProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Footer className="shrink-0 items-center justify-end gap-2">
			<p role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty tabular-nums">
				{said ?? (groups.length > 0 && marked.size === 0 ? t("library.health.unmarked") : null)}
			</p>
			<Close
				render={
					<Button type="button" variant="ghost" className={PILL}>
						{t("dialog.close")}
					</Button>
				}
			/>
			<Button type="button" data-call-fine variant="outline" disabled={busy || marked.size === 0} onClick={(): void => void callFine()} className={PILL}>
				{t(showsFine ? "library.health.notFine" : "library.health.fine", { count: marked.size })}
			</Button>
			{!showsFine && (
				<Button type="button" data-bin-files disabled={busy || marked.size === 0} onClick={(): void => void bin()} className={cn(PILL, "px-5")}>
					{t("library.health.bin", { count: marked.size })}
				</Button>
			)}
		</Footer>
	);
}
