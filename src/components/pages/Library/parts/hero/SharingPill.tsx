import { ShareNetworkIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { NOTE_PILL } from "./classes.ts";

import type { ReactNode } from "react";

/**
 * How many things of this library you share now, as the way to *What you share*. Nothing when there are none.
 *
 * @example
 * ```tsx
 * <SharingPill count={2} onOpen={openShared} />
 * ```
 */
export default function SharingPill({ count, onOpen }: { count: number; onOpen: () => void }): ReactNode {
	// Hooks
	const t = useT();

	if (count === 0) return null;
	return (
		<button type="button" data-sharing-line onClick={onOpen} className={NOTE_PILL}>
			<ShareNetworkIcon aria-hidden weight="bold" className="size-4 text-primary" />
			{t("library.shared.line", { count })}
		</button>
	);
}
