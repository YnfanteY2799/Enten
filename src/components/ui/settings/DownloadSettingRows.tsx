import { useSettingsSlice, type SeedAction, type StalledAction } from "@/stores/settingsStore.ts";
import { Fragment, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SegmentedRow from "./SegmentedRow.tsx";
import StepperRow from "./StepperRow.tsx";
import SwitchRow from "./SwitchRow.tsx";

export type DownloadSetting =
	| "seedRatio"
	| "seedHours"
	| "seedAction"
	| "seedPrivate"
	| "stopWhenDone"
	| "stalledAfter"
	| "stalledAction"
	| "reserveGb"
	| "preflight"
	| "alertBelowGb"
	| "pauseWhenLow";

const SEED_ACTIONS: ReadonlyArray<SeedAction> = ["pause", "remove"];
const STALLED_ACTIONS: ReadonlyArray<StalledAction> = ["offer", "auto", "off"];

/**
 * Rows for `downloads.*` and `storage.*`, in the order asked for. Settings → Downloads and the Downloads page sheet both use it.
 *
 * Trap: `reserveGb` is clamped by the backend to 5–500 in steps of 5; the stepper mirrors that and the next disk check picks it up without a restart.
 *
 * @example
 * ```tsx
 * <DownloadSettingRows show={["seedRatio", "seedHours"]} />
 * ```
 */
export default function DownloadSettingRows({ show }: { show: ReadonlyArray<DownloadSetting> }): ReactNode {
	// Hooks
	const t = useT();
	const { value: downloads, ready: downloadsReady, patch: patchDownloads } = useSettingsSlice("downloads");
	const { value: storage, ready: storageReady, patch: patchStorage } = useSettingsSlice("storage");

	// Functions
	function row(name: DownloadSetting): ReactNode {
		const key = `settings.downloads.${name}`;
		const text = { title: t(key), hint: t(`${key}Hint`) };
		const download = { ...text, disabled: !downloadsReady };
		const disk = { ...text, disabled: !storageReady };

		switch (name) {
			case "seedRatio":
				return (
					<StepperRow {...download} min={0} max={20} step={0.25} value={downloads.seedRatio} onChange={(seedRatio): void => patchDownloads({ seedRatio })} />
				);
			case "seedHours":
				return (
					<StepperRow
						{...download}
						unit="h"
						min={0}
						max={8760}
						step={1}
						value={downloads.seedHours}
						onChange={(seedHours): void => patchDownloads({ seedHours })}
					/>
				);
			case "seedAction":
				return (
					<SegmentedRow
						{...download}
						value={downloads.seedAction}
						onChange={(seedAction): void => patchDownloads({ seedAction })}
						options={SEED_ACTIONS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "seedPrivate":
				return <SwitchRow {...download} checked={downloads.seedPrivate} onChange={(seedPrivate): void => patchDownloads({ seedPrivate })} />;
			case "stopWhenDone":
				return <SwitchRow {...download} checked={downloads.stopWhenDone} onChange={(stopWhenDone): void => patchDownloads({ stopWhenDone })} />;
			case "stalledAfter":
				return (
					<StepperRow
						{...download}
						min={5}
						max={720}
						step={5}
						unit="min"
						value={downloads.stalledAfterMin}
						onChange={(stalledAfterMin): void => patchDownloads({ stalledAfterMin })}
					/>
				);
			case "stalledAction":
				return (
					<SegmentedRow
						{...download}
						value={downloads.stalledAction}
						onChange={(stalledAction): void => patchDownloads({ stalledAction })}
						options={STALLED_ACTIONS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "reserveGb":
				return (
					<StepperRow {...disk} unit="GB" min={5} max={500} step={5} value={storage.reserveGb} onChange={(reserveGb): void => patchStorage({ reserveGb })} />
				);
			case "preflight":
				return <SwitchRow {...disk} checked={storage.preflight} onChange={(preflight): void => patchStorage({ preflight })} />;
			case "alertBelowGb":
				return (
					<StepperRow
						{...disk}
						unit="GB"
						min={1}
						max={500}
						step={1}
						value={storage.alertBelowGb}
						onChange={(alertBelowGb): void => patchStorage({ alertBelowGb })}
					/>
				);
			case "pauseWhenLow":
				return <SwitchRow {...disk} checked={storage.pauseWhenLow} onChange={(pauseWhenLow): void => patchStorage({ pauseWhenLow })} />;
		}
	}

	return show.map((name) => <Fragment key={name}>{row(name)}</Fragment>);
}
