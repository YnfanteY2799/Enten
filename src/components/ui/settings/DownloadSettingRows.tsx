import useUndoableSlice, { type ShownChange } from "@/utils/hooks/useUndoableSlice.ts";
import type { GetFrom, QueueOrder, SeedAction, StalledAction } from "@/stores/settingsStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { Fragment, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { safetyLevelOptions } from "./safetyLevels.tsx";
import SegmentedRow from "./SegmentedRow.tsx";
import StepperRow from "./StepperRow.tsx";
import AdapterRow from "./AdapterRow.tsx";
import SwitchRow from "./SwitchRow.tsx";
import PortRow from "./PortRow.tsx";

export type DownloadSetting =
	| "queueOrder"
	| "seedRatio"
	| "seedHours"
	| "seedAction"
	| "seedPrivate"
	| "shareWhenDone"
	| "stalledAfter"
	| "stalledAction"
	| "reserveGb"
	| "preflight"
	| "alertBelowGb"
	| "pauseWhenLow"
	| "directParallel"
	| "directPerHost"
	| "perTransferLimits"
	| "getFrom"
	| "port"
	| "upnp"
	| "dht"
	| "maxPeers"
	| "bindInterface"
	| "killSwitch"
	| "safetyLevel"
	| "notifyFinished";

/** Rows whose words live with another Settings page; the rest are `settings.downloads.<name>`. */
const TEXT_KEYS: Partial<Record<DownloadSetting, string>> = { killSwitch: "settings.network.vpn.killSwitch", bindInterface: "settings.network.vpn.bind" };

const QUEUE_ORDERS: ReadonlyArray<QueueOrder> = ["manual", "newest", "smallest"];
const SEED_ACTIONS: ReadonlyArray<SeedAction> = ["pause", "remove"];
const STALLED_ACTIONS: ReadonlyArray<StalledAction> = ["offer", "auto", "off"];
const GET_FROM: ReadonlyArray<GetFrom> = ["torrentFile", "magnet"];

/**
 * Rows for `downloads.*`, `storage.*`, `directSources.*`, `safety.level` and `notifications.onDownloadFinished`, in the order asked for.
 * Settings → Downloads, Settings → Network and the Downloads page sheet use it.
 *
 * `queueOrder` is the current mode's; the other mode keeps its own.
 *
 * Trap: `reserveGb` is clamped by the backend to 5–500 in steps of 5; the stepper mirrors that and the next disk check picks it up without a restart.
 * `port`, `upnp`, `dht`, `maxPeers` and `bindInterface` restart the torrent session, which takes a few seconds.
 *
 * @example
 * ```tsx
 * <DownloadSettingRows show={["seedRatio", "seedHours"]} undoable />
 * ```
 */
type DownloadSettingRowsProps = {
	show: ReadonlyArray<DownloadSetting>;
	/** Each change shows an undo toast (the Downloads page sheet, F82). */
	undoable?: boolean;
};

export default function DownloadSettingRows({ show, undoable = false }: DownloadSettingRowsProps): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const { value: downloads, ready: downloadsReady, patch: patchDownloads } = useUndoableSlice("downloads", undoable);
	const { value: storage, ready: storageReady, patch: patchStorage } = useUndoableSlice("storage", undoable);
	const { value: direct, ready: directReady, patch: patchDirect } = useUndoableSlice("directSources", undoable);
	const { value: safety, ready: safetyReady, patch: patchSafety } = useUndoableSlice("safety", undoable);
	const { value: notifications, ready: notificationsReady, patch: patchNotifications } = useUndoableSlice("notifications", undoable);

	// Functions
	function row(name: DownloadSetting): ReactNode {
		const key = TEXT_KEYS[name] ?? `settings.downloads.${name}`;
		// The queue order says episodes or chapters.
		const text = { title: t(key), hint: t(name === "queueOrder" ? `${key}Hint.${mode}` : `${key}Hint`) };
		const download = { ...text, disabled: !downloadsReady };
		const disk = { ...text, disabled: !storageReady };
		// What the undo toast says about the new value.
		const said = (value: number | boolean, unit?: string): ShownChange => ({
			name: text.title,
			value: typeof value === "boolean" ? t(value ? "undo.on" : "undo.off") : unit ? `${value} ${unit}` : String(value),
		});
		const option = (value: string): ShownChange => ({ name: text.title, value: t(`${key}.${value}`) });

		switch (name) {
			case "queueOrder":
				return (
					<SegmentedRow
						{...download}
						value={downloads.queueOrder[mode]}
						onChange={(order): void => patchDownloads({ queueOrder: { ...downloads.queueOrder, [mode]: order } }, option(order))}
						options={QUEUE_ORDERS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "seedRatio":
				return (
					<StepperRow
						{...download}
						min={0}
						max={20}
						step={0.25}
						value={downloads.seedRatio}
						onChange={(seedRatio): void => patchDownloads({ seedRatio }, said(seedRatio))}
					/>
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
						onChange={(seedHours): void => patchDownloads({ seedHours }, said(seedHours, "h"))}
					/>
				);
			case "seedAction":
				return (
					<SegmentedRow
						{...download}
						value={downloads.seedAction}
						onChange={(seedAction): void => patchDownloads({ seedAction }, option(seedAction))}
						options={SEED_ACTIONS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "seedPrivate":
				return <SwitchRow {...download} checked={downloads.seedPrivate} onChange={(seedPrivate): void => patchDownloads({ seedPrivate }, said(seedPrivate))} />;
			case "shareWhenDone":
				return (
					<SwitchRow
						{...download}
						checked={downloads.shareWhenDone}
						onChange={(shareWhenDone): void => patchDownloads({ shareWhenDone }, said(shareWhenDone))}
					/>
				);
			case "stalledAfter":
				return (
					<StepperRow
						{...download}
						min={5}
						max={720}
						step={5}
						unit="min"
						value={downloads.stalledAfterMin}
						onChange={(stalledAfterMin): void => patchDownloads({ stalledAfterMin }, said(stalledAfterMin, "min"))}
					/>
				);
			case "stalledAction":
				return (
					<SegmentedRow
						{...download}
						value={downloads.stalledAction}
						onChange={(stalledAction): void => patchDownloads({ stalledAction }, option(stalledAction))}
						options={STALLED_ACTIONS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "reserveGb":
				return (
					<StepperRow
						{...disk}
						unit="GB"
						min={5}
						max={500}
						step={5}
						value={storage.reserveGb}
						onChange={(reserveGb): void => patchStorage({ reserveGb }, said(reserveGb, "GB"))}
					/>
				);
			case "preflight":
				return <SwitchRow {...disk} checked={storage.preflight} onChange={(preflight): void => patchStorage({ preflight }, said(preflight))} />;
			case "alertBelowGb":
				return (
					<StepperRow
						{...disk}
						unit="GB"
						min={1}
						max={500}
						step={1}
						value={storage.alertBelowGb}
						onChange={(alertBelowGb): void => patchStorage({ alertBelowGb }, said(alertBelowGb, "GB"))}
					/>
				);
			case "pauseWhenLow":
				return <SwitchRow {...disk} checked={storage.pauseWhenLow} onChange={(pauseWhenLow): void => patchStorage({ pauseWhenLow }, said(pauseWhenLow))} />;
			case "directParallel":
				return (
					<StepperRow
						{...text}
						min={1}
						max={8}
						step={1}
						disabled={!directReady}
						value={direct.maxParallel}
						onChange={(maxParallel): void => patchDirect({ maxParallel }, said(maxParallel))}
					/>
				);
			case "directPerHost":
				return (
					<StepperRow
						{...text}
						min={1}
						max={4}
						step={1}
						disabled={!directReady}
						value={direct.perHost}
						onChange={(perHost): void => patchDirect({ perHost }, said(perHost))}
					/>
				);
			case "perTransferLimits":
				return (
					<SwitchRow
						{...download}
						checked={downloads.perTransferLimits}
						onChange={(perTransferLimits): void => patchDownloads({ perTransferLimits }, said(perTransferLimits))}
					/>
				);
			case "getFrom":
				return (
					<SegmentedRow
						{...download}
						value={downloads.getFrom}
						onChange={(getFrom): void => patchDownloads({ getFrom }, option(getFrom))}
						options={GET_FROM.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "port":
				return (
					<PortRow
						{...download}
						value={downloads.port}
						anyLabel={t("settings.downloads.portAny")}
						onChange={(port): void => patchDownloads({ port }, { name: text.title, value: port === null ? t("settings.downloads.portAny") : String(port) })}
					/>
				);
			case "upnp":
				return <SwitchRow {...download} checked={downloads.upnp} onChange={(upnp): void => patchDownloads({ upnp }, said(upnp))} />;
			case "dht":
				return <SwitchRow {...download} checked={downloads.dht} onChange={(dht): void => patchDownloads({ dht }, said(dht))} />;
			case "maxPeers":
				return (
					<StepperRow
						{...download}
						min={10}
						max={500}
						step={10}
						value={downloads.maxPeers}
						onChange={(maxPeers): void => patchDownloads({ maxPeers }, said(maxPeers))}
					/>
				);
			case "bindInterface":
				return (
					<AdapterRow
						disabled={!downloadsReady}
						value={downloads.bindInterface}
						onChange={(bindInterface): void =>
							patchDownloads({ bindInterface }, { name: t("settings.network.vpn.bind"), value: bindInterface ?? t("settings.network.vpn.bindAny") })
						}
					/>
				);
			case "killSwitch":
				return <SwitchRow {...download} checked={downloads.killSwitch} onChange={(killSwitch): void => patchDownloads({ killSwitch }, said(killSwitch))} />;
			case "safetyLevel":
				return (
					<SegmentedRow
						{...text}
						disabled={!safetyReady}
						value={safety.level}
						options={safetyLevelOptions(t)}
						onChange={(level): void => patchSafety({ level }, { name: text.title, value: t(`settings.safety.level.${level}`) })}
					/>
				);
			case "notifyFinished":
				return (
					<SwitchRow
						{...text}
						disabled={!notificationsReady}
						checked={notifications.onDownloadFinished}
						onChange={(onDownloadFinished): void => patchNotifications({ onDownloadFinished }, said(onDownloadFinished))}
					/>
				);
		}
	}

	return show.map((name) => <Fragment key={name}>{row(name)}</Fragment>);
}
