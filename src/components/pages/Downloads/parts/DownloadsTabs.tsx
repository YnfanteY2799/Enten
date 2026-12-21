import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { DOWNLOADS_TABS, type DownloadsTab } from "../utils/index.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { ArrowUpIcon, StackIcon, type Icon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type DownloadsTabsProps = {
	tab: DownloadsTab;
	counts: Record<DownloadsTab, number>;
	/** Rows are split by series. */
	grouped: boolean;
	/** The next episode or chapter of each series goes first. */
	boosted: boolean;
	mode: Mode;
	onTabChange: (tab: DownloadsTab) => void;
	onGroupedChange: (grouped: boolean) => void;
	onBoostedChange: (boosted: boolean) => void;
	children: ReactNode;
};

const TRIGGER_CLASS = "rounded-full px-3 py-1.5 text-[13.5px] font-medium aria-selected:font-semibold";

function Count({ value }: { value: number }): ReactNode {
	return <span className="ms-0.5 text-[11.5px] tabular-nums opacity-70">{value}</span>;
}

type ListSwitchProps = {
	icon: Icon;
	label: string;
	hint: string;
	on: boolean;
	/** The look while it is on. */
	onClassName: string;
	/** It stays in sight where it would change nothing, and the hint says why. */
	isIdle?: boolean;
	onChange: (on: boolean) => void;
};

function ListSwitch({ icon: Glyph, label, hint, on, onClassName, isIdle = false, onChange }: ListSwitchProps): ReactNode {
	return (
		<Tooltip.Trigger
			label={hint}
			tipClassName="max-w-64 text-pretty whitespace-normal"
			render={
				<button
					type="button"
					aria-pressed={on}
					aria-disabled={isIdle}
					onClick={(): void => {
						if (!isIdle) onChange(!on);
					}}
					className={cn(
						FOCUS_RING,
						"inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13px] font-medium text-foreground/80 transition-colors",
						on ? onClassName : "hover:bg-foreground/5",
						isIdle && "cursor-default opacity-45",
					)}
				>
					<Glyph aria-hidden weight="bold" className="size-3.5" />
					{label}
				</button>
			}
		/>
	);
}

/**
 * Quiet state tabs with counts, and the two switches for the list: group by series, and boost what's next.
 *
 * @example
 * ```tsx
 * <DownloadsTabs mode="anime" tab={tab} counts={counts} grouped boosted onTabChange={setTab} … >{list}</DownloadsTabs>
 * ```
 */
export default function DownloadsTabs(props: DownloadsTabsProps): ReactNode {
	// Props
	const { tab, mode, counts, grouped, boosted, onTabChange, onGroupedChange, onBoostedChange, children } = props;

	// Hooks
	const t = useT();

	// Constants
	// In the line the order is the point, and direct downloads are a section of their own.
	const groupIsIdle = tab === "queued" || tab === "direct";

	return (
		<Tabs
			lazy
			variant="underline"
			size="sm"
			value={tab}
			onValueChange={(next): void => {
				const match = DOWNLOADS_TABS.find((item) => item === next);
				onTabChange(match ?? "all");
			}}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<Tabs.List overflow aria-label={t("downloads.title")} className="gap-1 border-b-0">
					{DOWNLOADS_TABS.map((value) => (
						<Tabs.Trigger key={value} value={value} indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
							{t(`downloads.tab.${value}`)}
							{counts[value] > 0 && <Count value={counts[value]} />}
						</Tabs.Trigger>
					))}
				</Tabs.List>
				<Tooltip.Provider delay={300} side="top" sideOffset={8} preset="snappy">
					<div className="flex flex-wrap items-center gap-2">
						<ListSwitch
							on={grouped}
							icon={StackIcon}
							isIdle={groupIsIdle}
							onChange={onGroupedChange}
							label={t("downloads.group.toggle")}
							hint={t(groupIsIdle ? "downloads.group.idle" : "downloads.group.hint")}
							onClassName="border-foreground bg-foreground text-background"
						/>
						<ListSwitch
							on={boosted}
							icon={ArrowUpIcon}
							onChange={onBoostedChange}
							label={t("downloads.boost.toggle")}
							hint={t(`downloads.boost.hint.${mode}`)}
							onClassName="border-primary/35 bg-primary/10 text-primary hover:bg-primary/15"
						/>
					</div>
				</Tooltip.Provider>
			</div>
			<Tabs.Content value={tab}>{children}</Tabs.Content>
		</Tabs>
	);
}
