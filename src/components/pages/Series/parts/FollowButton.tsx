import { BellSimpleIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL } from "./card.ts";

import type { RuleModel } from "@/components/pages/Following/utils/useRule.ts";
import type { ReactNode } from "react";

/**
 * *Follow*, or *Following* once there is a rule. Both open the rule. Nothing until it is known which of the two.
 *
 * @example
 * ```tsx
 * <FollowButton follow={follow} onOpen={() => setRuling(true)} />
 * ```
 */
export default function FollowButton({ follow, onOpen }: { follow: RuleModel; onOpen: () => void }): ReactNode {
	const { rule } = follow;

	// Hooks
	const t = useT();

	if (rule === undefined) return null;
	const state = rule === null ? "follow" : rule.enabled ? "following" : "resting";
	return (
		<button type="button" data-follow={state} title={t(`rules.${state}.hint`)} onClick={onOpen} className={cn(FOCUS_RING, PILL)}>
			<BellSimpleIcon aria-hidden weight={state === "following" ? "fill" : "bold"} className={cn("size-4.5", state === "following" && "text-primary")} />
			{t(`rules.${state}`)}
		</button>
	);
}
