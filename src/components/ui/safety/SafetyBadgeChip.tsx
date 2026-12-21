import { ShieldCheckIcon, ShieldSlashIcon, ShieldWarningIcon, type Icon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Chip from "@/components/ui/Chip.tsx";

import type { SafetyBadge } from "@/types/common.ts";
import type { ReactNode } from "react";

const BADGE_CLASS: Record<SafetyBadge, string> = {
	clean: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	skipped: "bg-amber-500/10 text-amber-800 dark:text-amber-200",
	blocked: "bg-destructive/10 text-destructive",
	unchecked: "bg-muted text-muted-foreground",
};

const BADGE_ICON: Record<SafetyBadge, Icon | null> = {
	clean: ShieldCheckIcon,
	skipped: ShieldWarningIcon,
	blocked: ShieldSlashIcon,
	unchecked: null,
};

/**
 * Compact Safety status chip for a row or file.
 *
 * @example
 * ```tsx
 * <SafetyBadgeChip badge="skipped" />
 * ```
 */
export default function SafetyBadgeChip({ badge }: { badge: SafetyBadge }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const Glyph = BADGE_ICON[badge];

	return (
		<Chip className={cn("inline-flex items-center gap-1 whitespace-nowrap", BADGE_CLASS[badge])}>
			{Glyph && <Glyph aria-hidden weight="fill" className="size-3" />}
			{t(`downloads.safety.${badge}`)}
		</Chip>
	);
}
