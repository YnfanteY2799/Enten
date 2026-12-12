import { SPRING_SNAPPY } from "@/components/ui/animated/shared/motion-presets.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { SettingsGroup, SettingsGroupId } from "../utils/index.ts";
import type { ReactNode } from "react";

type SettingsNavProps = {
	active: SettingsGroupId;
	groups: ReadonlyArray<SettingsGroup>;
	onSelect: (id: SettingsGroupId) => void;
};

/**
 * Sticky grouped nav for Settings. Active item is a soft pill with a shared `layoutId` ring.
 *
 * @example
 * ```tsx
 * <SettingsNav groups={groups} active={group} onSelect={setGroup} />
 * ```
 */
export default function SettingsNav({ groups, active, onSelect }: SettingsNavProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<nav aria-label={t("settings.nav.aria")} className="flex w-60 shrink-0 flex-col gap-0.5 max-md:w-full max-md:flex-row max-md:gap-1 max-md:overflow-x-auto">
			{groups.map((group) => {
				const selected = group.id === active;
				const Icon = group.icon;
				return (
					<button
						key={group.id}
						type="button"
						aria-current={selected ? "page" : undefined}
						onClick={(): void => onSelect(group.id)}
						className={cn(
							"relative flex items-center gap-2.5 rounded-full px-3 py-2 text-left text-[13.5px] font-medium",
							"outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
							selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
							"max-md:shrink-0",
						)}
					>
						{selected ? (
							<m.span layoutId="settings-nav-pill" className="absolute inset-0 rounded-full bg-foreground/6 dark:bg-foreground/9" transition={SPRING_SNAPPY} />
						) : null}
						<Icon weight={selected ? "fill" : "regular"} className="relative size-4 shrink-0" aria-hidden />
						<span className="relative">{t(group.labelKey)}</span>
					</button>
				);
			})}
		</nav>
	);
}
