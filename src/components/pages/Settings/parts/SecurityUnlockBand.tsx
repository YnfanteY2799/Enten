import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { LockKeyIcon } from "@phosphor-icons/react";
import { lockOsVerify } from "@/api/Lock/index.ts";
import { useState, type ReactNode } from "react";
import SecurityBand from "./SecurityBand.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

import type { LockFlags } from "../utils/securitySettings.ts";

type SecurityUnlockBandProps = {
	ready: boolean;
	enabled: boolean;
	flags: LockFlags;
	lockBusy: boolean;
	onLockNow: () => void;
	onChangePin: () => void;
	onPasskey: (next: boolean) => void;
};

function readIpcMessage(cause: unknown): string {
	if (typeof cause !== "object" || cause === null) return "";
	const bag = cause as { message?: unknown };
	return typeof bag.message === "string" ? bag.message : "";
}

/**
 * Unlocking group: Hello / passkey probe, lock now, change PIN.
 */
export default function SecurityUnlockBand({ ready, enabled, flags, lockBusy, onPasskey, onLockNow, onChangePin }: SecurityUnlockBandProps): ReactNode {
	// State
	const [helloBusy, setHelloBusy] = useState<boolean>(false);
	const [helloResult, setHelloResult] = useState<"ok" | "fail" | null>(null);
	const [helloReason, setHelloReason] = useState<string>("");

	// Hooks
	const t = useT();

	// Functions
	async function tryHello(): Promise<void> {
		setHelloBusy(true);
		setHelloResult(null);
		setHelloReason("");
		try {
			if (!isTauriRuntime()) {
				setHelloResult("fail");
				setHelloReason(t("settings.security.tryHelloFail"));
				return;
			}
			// Probe only — no unlock / Forgot bypass side effects.
			const result = await lockOsVerify();
			setHelloResult(result.ok ? "ok" : "fail");
			if (!result.ok) setHelloReason(result.reason ?? t("settings.security.tryHelloFail"));
		} catch (cause) {
			setHelloResult("fail");
			setHelloReason(readIpcMessage(cause) || t("settings.security.tryHelloFail"));
		} finally {
			setHelloBusy(false);
		}
	}

	return (
		<SecurityBand title={t("settings.security.groupUnlock")} mark="開">
			<SettingRow title={t("settings.security.passkey")} hint={t("settings.security.passkeyHint")}>
				<Switch
					disabled={!ready || !enabled}
					checked={enabled && flags.passkey}
					ariaLabel={t("settings.security.passkey")}
					onCheckedChange={(next): void => {
						setHelloResult(null);
						onPasskey(next);
					}}
				/>
			</SettingRow>
			{enabled ? (
				<>
					{flags.passkey && (
						<div className="flex flex-wrap items-center gap-2 border-b border-border/50 py-3.5">
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={!ready || helloBusy}
								state={helloBusy ? "loading" : undefined}
								loadingText={t("settings.security.tryHelloWaiting")}
								onClick={(): void => void tryHello()}
							>
								{t("settings.security.tryHello")}
							</Button>
							{helloResult === "ok" && <p className="text-[12.5px] text-muted-foreground">{t("settings.security.tryHelloOk")}</p>}
							{helloResult === "fail" && (
								<p className="max-w-[42ch] text-[12.5px] text-red-700 dark:text-red-300">{helloReason || t("settings.security.tryHelloFail")}</p>
							)}
						</div>
					)}
					<SettingRow title={t("settings.security.wrongTries")} hint={t("settings.security.wrongTriesHint")}>
						<span className="sr-only">{t("settings.security.wrongTries")}</span>
					</SettingRow>
					<div className="flex flex-wrap gap-2 py-3.5">
						<Button type="button" size="sm" onClick={onLockNow}>
							<LockKeyIcon weight="bold" className="size-3.5" aria-hidden />
							{t("settings.security.lockNow")}
						</Button>
						<Button type="button" size="sm" variant="outline" disabled={lockBusy} onClick={onChangePin}>
							{t("settings.security.changePin")}
						</Button>
					</div>
					<p className="border-t border-border/50 py-3 text-[12px] leading-relaxed text-muted-foreground">{t("settings.security.forgotNote")}</p>
				</>
			) : (
				<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.security.lockOffGates")}</p>
			)}
		</SecurityBand>
	);
}
