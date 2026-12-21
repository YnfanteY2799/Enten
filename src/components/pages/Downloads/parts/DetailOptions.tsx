import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import DownloadLimitRow from "./DownloadLimitRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";

import type { SeedUntil, TransferOptions, TransferPriority } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DetailOptionsProps = { options: TransferOptions; busy: boolean; onChange: (options: TransferOptions) => void };

const PRIORITIES: ReadonlyArray<TransferPriority> = ["high", "normal", "low"];
const SEED_GOALS: ReadonlyArray<SeedUntil> = ["default", "ratio1", "ratio2", "hours48", "never"];

/** The same track as the speed limit has. */
const TRACK = "max-w-full overflow-x-auto border-transparent bg-foreground/6";

function OptionBlock({ title, hint, children }: { title: string; hint: string; children: ReactNode }): ReactNode {
	return (
		<section className="flex flex-col items-start gap-3 px-4 py-4">
			<div>
				<h3 className="text-[14px] font-semibold">{title}</h3>
				<p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{hint}</p>
			</div>
			{children}
		</section>
	);
}

/**
 * What can be set for one download only: its speed limit, its place in line, and how long it shares.
 * The limit hides while `downloads.perTransferLimits` is off, unless this download already has one.
 *
 * @example
 * ```tsx
 * <DetailOptions options={torrent.options} busy={false} onChange={save} />
 * ```
 */
export default function DetailOptions({ options, busy, onChange }: DetailOptionsProps): ReactNode {
	// Hooks
	const t = useT();
	const { value: downloads } = useSettingsSlice("downloads");

	// Constants
	// A limit set before the switch went off stays visible, so it can still be taken away.
	const showLimit = downloads.perTransferLimits || options.limitKbps !== null;

	return (
		<div className="@container divide-y divide-border/60 rounded-2xl border border-border/70 bg-card/60">
			{showLimit && (
				<OptionBlock title={t("downloads.options.limit")} hint={t("downloads.options.limitHint")}>
					<DownloadLimitRow
						hideLabel
						direction="down"
						disabled={busy}
						kbps={options.limitKbps}
						label={t("downloads.options.limitRow")}
						onChange={(limitKbps): void => onChange({ ...options, limitKbps })}
					/>
				</OptionBlock>
			)}
			<OptionBlock title={t("downloads.options.priority")} hint={t("downloads.options.priorityHint")}>
				<Segmented
					disabled={busy}
					value={options.priority}
					className={TRACK}
					aria-label={t("downloads.options.priority")}
					onValueChange={(priority): void => onChange({ ...options, priority })}
					options={PRIORITIES.map((value) => ({ value, label: t(`downloads.options.priority.${value}`) }))}
				/>
			</OptionBlock>
			<OptionBlock title={t("downloads.options.seed")} hint={t("downloads.options.seedHint")}>
				<Segmented
					disabled={busy}
					value={options.seedUntil}
					className={TRACK}
					aria-label={t("downloads.options.seed")}
					onValueChange={(seedUntil): void => onChange({ ...options, seedUntil })}
					options={SEED_GOALS.map((value) => ({ value, label: t(`downloads.options.seed.${value}`) }))}
				/>
			</OptionBlock>
		</div>
	);
}
