import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { TRANSFER_PRIORITIES } from "../utils/index.ts";
import DownloadLimitRow from "./DownloadLimitRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";

import type { SeedUntil, TransferOptions } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

type DetailOptionsProps = { options: TransferOptions; busy: boolean; onChange: (options: TransferOptions) => void };

/** `TransferOptions.share` as a choice: `null` follows Settings. */
const SHARE_CHOICES = [
	{ value: "default", share: null },
	{ value: "yes", share: true },
	{ value: "no", share: false },
] as const;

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
 * What can be set for one download only: its speed limit, its place in line, if it shares, and until when.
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
	const shares = options.share ?? downloads.shareWhenDone;
	const shareDefault = t(downloads.shareWhenDone ? "downloads.options.share.defaultOn" : "downloads.options.share.defaultOff");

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
					options={TRANSFER_PRIORITIES.map((value) => ({ value, label: t(`downloads.options.priority.${value}`) }))}
				/>
			</OptionBlock>
			<OptionBlock title={t("downloads.options.share")} hint={t("downloads.options.shareHint")}>
				<Segmented
					disabled={busy}
					className={TRACK}
					aria-label={t("downloads.options.share")}
					value={SHARE_CHOICES.find((choice) => choice.share === options.share)?.value ?? "default"}
					onValueChange={(value): void => onChange({ ...options, share: SHARE_CHOICES.find((choice) => choice.value === value)?.share ?? null })}
					options={SHARE_CHOICES.map(({ value }) => ({ value, label: value === "default" ? shareDefault : t(`downloads.options.share.${value}`) }))}
				/>
			</OptionBlock>
			<OptionBlock title={t("downloads.options.seed")} hint={t("downloads.options.seedHint")}>
				<Segmented
					disabled={busy || !shares}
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
