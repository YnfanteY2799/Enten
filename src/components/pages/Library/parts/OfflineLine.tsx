import { NOTICE_LINE, NOTICE_PRESS } from "../utils/notices.ts";
import { PlugsIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * *Scan now* could not reach the folder of this mode, with the way to its setting.
 *
 * @example
 * ```tsx
 * {offline && <OfflineLine mode="anime" />}
 * ```
 */
export default function OfflineLine({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div role="status" className={NOTICE_LINE}>
			<PlugsIcon aria-hidden weight="duotone" className="size-5 text-amber-700 dark:text-amber-400" />
			<p className="min-w-0 flex-1">{t("library.scan.offline", { mode })}</p>
			<Link to="/Settings?g=library" className={cn(NOTICE_PRESS, "inline-flex items-center")}>
				{t("settings.folders.open")}
			</Link>
		</div>
	);
}
