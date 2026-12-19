import { DEFAULT_LOCK_FLAGS, type LockStatus, type PinFlow } from "../utils/securitySettings.ts";
import { lockChange, lockDisable, lockSetPin } from "@/api/Lock/index.ts";
import NewPinPad from "@/components/session/parts/NewPinPad.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import PinPad from "@/components/session/parts/PinPad.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

type SecurityPinPanelProps = { flow: Exclude<PinFlow, "off">; onClose: () => void; onStatus: (status: LockStatus) => void };

/**
 * Inline PIN pad for enable / disable / change in Settings → Security.
 * Parent owns which flow is open; this panel owns the pending digits. Unmount it to cancel.
 *
 * @example
 * ```tsx
 * {flow !== "off" && <SecurityPinPanel key={flow} flow={flow} onClose={close} onStatus={applyStatus} />}
 * ```
 */
export default function SecurityPinPanel({ flow, onClose, onStatus }: SecurityPinPanelProps): ReactNode {
	// State
	const [oldPin, setOldPin] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const confirmCopy = { label: t("settings.security.pinConfirm"), hint: t("settings.security.pinConfirmHint") };

	// Functions
	/** Run one lock call and close on success. `preview` is the result shown in the browser, where there is no backend. */
	async function submit(request: () => Promise<LockStatus>, preview: LockStatus | null): Promise<boolean> {
		try {
			const status = isTauriRuntime() ? await request() : preview;
			if (status) onStatus(status);
			onClose();
			return true;
		} catch {
			return false;
		}
	}

	function onEnable(pin: string): Promise<boolean> {
		return submit(() => lockSetPin(pin), { enabled: true, locked: false, waitS: 0, flags: DEFAULT_LOCK_FLAGS });
	}

	function onDisable(pin: string): Promise<boolean> {
		return submit(() => lockDisable(pin), { enabled: false, locked: false, waitS: 0, flags: DEFAULT_LOCK_FLAGS });
	}

	function onOldPin(pin: string): boolean {
		setOldPin(pin);
		return true;
	}

	function onChange(old: string, pin: string): Promise<boolean> {
		return submit(() => lockChange(old, pin), null);
	}

	function renderPad(): ReactNode {
		if (flow === "enable") {
			return (
				<NewPinPad
					size="sm"
					onMatch={onEnable}
					confirm={confirmCopy}
					wrongLabel={t("settings.security.pinMismatch")}
					enter={{ label: t("settings.security.pinEnter"), hint: t("settings.security.pinEnterHint") }}
				/>
			);
		}
		if (flow === "disable") {
			return (
				<PinPad
					size="sm"
					onDone={onDisable}
					wrongLabel={t("session.lock.wrong")}
					label={t("settings.security.pinDisable")}
					hint={t("settings.security.pinDisableHint")}
				/>
			);
		}
		if (oldPin === null) {
			return (
				<PinPad
					size="sm"
					onDone={onOldPin}
					wrongLabel={t("session.lock.wrong")}
					label={t("settings.security.pinCurrent")}
					hint={t("settings.security.pinCurrentHint")}
				/>
			);
		}
		return (
			<NewPinPad
				size="sm"
				confirm={confirmCopy}
				onMismatch={(): void => setOldPin(null)}
				wrongLabel={t("settings.security.pinMismatch")}
				onMatch={(pin): Promise<boolean> => onChange(oldPin, pin)}
				enter={{ label: t("settings.security.pinNew"), hint: t("settings.security.pinNewHint") }}
			/>
		);
	}

	return (
		<div className="flex flex-col items-center gap-3 border-b border-border/50 py-4">
			{renderPad()}
			<Button type="button" size="sm" variant="ghost" onClick={onClose}>
				{t("settings.security.cancelPin")}
			</Button>
		</div>
	);
}
