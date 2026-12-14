import Button from "@/components/ui/animated/form/button/index.tsx";
import PinPad from "@/components/session/parts/PinPad.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import { DEFAULT_LOCK_FLAGS, type LockStatus, type PinFlow } from "../utils/securitySettings.ts";

type SecurityPinPanelProps = {
	flow: PinFlow;
	onFlow: (flow: PinFlow) => void;
	onStatus: (status: LockStatus) => void;
};

/**
 * Inline PIN pad for enable / disable / change in Settings → Security.
 * Parent owns which flow is open; this panel owns the pending digits.
 */
export default function SecurityPinPanel({ flow, onFlow, onStatus }: SecurityPinPanelProps): ReactNode {
	// State
	const [pendingPin, setPendingPin] = useState<string>("");
	const [padKey, setPadKey] = useState<number>(0);

	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		setPadKey((key) => key + 1);
		if (flow === "off") setPendingPin("");
	}, [flow]);

	// Functions
	function restart(next: PinFlow): void {
		onFlow(next);
	}

	function cancel(): void {
		setPendingPin("");
		restart("off");
	}

	async function onEnableEnter(pin: string): Promise<boolean> {
		setPendingPin(pin);
		restart("enable-confirm");
		return true;
	}

	async function onEnableConfirm(pin: string): Promise<boolean> {
		if (pin !== pendingPin) {
			window.setTimeout((): void => {
				setPendingPin("");
				restart("enable-enter");
			}, 700);
			return false;
		}
		if (!isTauriRuntime()) {
			onStatus({ enabled: true, locked: false, waitS: 0, flags: DEFAULT_LOCK_FLAGS });
			cancel();
			return true;
		}
		try {
			const status = await invoke<LockStatus>("lock_set_pin", { pin });
			onStatus(status);
			cancel();
			return true;
		} catch {
			return false;
		}
	}

	async function onDisable(pin: string): Promise<boolean> {
		if (!isTauriRuntime()) {
			onStatus({ enabled: false, locked: false, waitS: 0, flags: DEFAULT_LOCK_FLAGS });
			cancel();
			return true;
		}
		try {
			const status = await invoke<LockStatus>("lock_disable", { pin });
			onStatus(status);
			cancel();
			return true;
		} catch {
			return false;
		}
	}

	async function onChangeOld(pin: string): Promise<boolean> {
		setPendingPin(pin);
		restart("change-enter");
		return true;
	}

	async function onChangeEnter(pin: string): Promise<boolean> {
		setPendingPin(`${pendingPin}|${pin}`);
		restart("change-confirm");
		return true;
	}

	async function onChangeConfirm(pin: string): Promise<boolean> {
		const [old, next] = pendingPin.split("|");
		if (!old || !next || pin !== next) {
			window.setTimeout((): void => {
				setPendingPin("");
				restart("change-old");
			}, 700);
			return false;
		}
		if (!isTauriRuntime()) {
			cancel();
			return true;
		}
		try {
			const status = await invoke<LockStatus>("lock_change", { old, pin: next });
			onStatus(status);
			cancel();
			return true;
		} catch {
			return false;
		}
	}

	// Constants
	if (flow === "off") return null;

	const pad =
		flow === "enable-enter" ? (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinEnter")} hint={t("settings.security.pinEnterHint")} wrongLabel={t("settings.security.pinMismatch")} onDone={onEnableEnter} />
		) : flow === "enable-confirm" ? (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinConfirm")} hint={t("settings.security.pinConfirmHint")} wrongLabel={t("settings.security.pinMismatch")} onDone={onEnableConfirm} />
		) : flow === "disable" ? (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinDisable")} hint={t("settings.security.pinDisableHint")} wrongLabel={t("session.lock.wrong")} onDone={onDisable} />
		) : flow === "change-old" ? (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinCurrent")} hint={t("settings.security.pinCurrentHint")} wrongLabel={t("session.lock.wrong")} onDone={onChangeOld} />
		) : flow === "change-enter" ? (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinNew")} hint={t("settings.security.pinNewHint")} wrongLabel={t("settings.security.pinMismatch")} onDone={onChangeEnter} />
		) : (
			<PinPad key={padKey} size="sm" label={t("settings.security.pinConfirm")} hint={t("settings.security.pinConfirmHint")} wrongLabel={t("settings.security.pinMismatch")} onDone={onChangeConfirm} />
		);

	return (
		<div className="flex flex-col items-center gap-3 border-b border-border/50 py-4">
			{pad}
			<Button type="button" size="sm" variant="ghost" onClick={cancel}>
				{t("settings.security.cancelPin")}
			</Button>
		</div>
	);
}
