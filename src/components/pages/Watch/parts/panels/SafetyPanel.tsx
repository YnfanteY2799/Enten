import { CheckCircleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

const CHECKS = ["kind", "scripts", "network", "shaders"] as const;

/**
 * *Safety checks*: what Enten looked at before the video opened, and what its player cannot do.
 *
 * @example
 * ```tsx
 * <SafetyPanel />
 * ```
 */
export default function SafetyPanel(): ReactNode {
	// Hooks
	const t = useT();

	return (
		<ul className="m-0 flex list-none flex-col gap-3 p-0">
			{CHECKS.map((check) => (
				<li key={check} className="flex items-start gap-2.5">
					<CheckCircleIcon aria-hidden weight="fill" className="mt-0.5 size-4.5 shrink-0 text-emerald-300" />
					<span className="text-pretty">{t(`watch.safety.${check}`)}</span>
				</li>
			))}
		</ul>
	);
}
