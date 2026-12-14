import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { EyeSlashIcon, LockKeyIcon } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import {
	DEFAULT_LOCK_FLAGS,
	DEFAULT_PRIVACY,
	autoLockShort,
	readLockFlags,
	readPrivacy,
	type LockFlags,
	type LockStatus,
	type PinFlow,
	type PrivacyFlags,
} from "../utils/securitySettings.ts";
import SecurityIdleCards from "../parts/SecurityIdleCards.tsx";
import SecurityPinPanel from "../parts/SecurityPinPanel.tsx";
import SecurityBand from "../parts/SecurityBand.tsx";
import SettingRow from "../parts/SettingRow.tsx";

type SecuritySectionProps = {
	title: string;
	mark: string;
};

type LockMethod = "off" | "pin";

function readIpcMessage(cause: unknown): string {
	if (typeof cause !== "object" || cause === null) return "";
	const bag = cause as { message?: unknown };
	return typeof bag.message === "string" ? bag.message : "";
}

/**
 * Settings → Security & privacy (F92), laid out like RC-16: App lock, Lock automatically,
 * Unlocking, Privacy, 18+. Saves on every change.
 *
 * Trap: picking PIN / Off opens the pad; cancelling leaves the real enabled state alone.
 *
 * @example
 * ```tsx
 * <SecuritySection title="Security & privacy" mark="鍵" />
 * ```
 */
export default function SecuritySection({ title }: SecuritySectionProps): ReactNode {
	// State
	const [ready, setReady] = useState<boolean>(false);
	const [enabled, setEnabled] = useState<boolean>(false);
	const [flags, setFlags] = useState<LockFlags>(DEFAULT_LOCK_FLAGS);
	const [privacy, setPrivacy] = useState<PrivacyFlags>(DEFAULT_PRIVACY);
	const [flow, setFlow] = useState<PinFlow>("off");
	const [helloBusy, setHelloBusy] = useState<boolean>(false);
	const [helloResult, setHelloResult] = useState<"ok" | "fail" | null>(null);
	const [helloReason, setHelloReason] = useState<string>("");

	// Hooks
	const t = useT();
	const lockNow = useSessionStore((state) => state.lock);
	const incognito = useSessionStore((state) => state.incognito);
	const setIncognito = useSessionStore((state) => state.setIncognito);

	// Memoized Functions
	const applyStatus = useCallback((status: LockStatus): void => {
		const nextFlags = readLockFlags(status.flags);
		setEnabled(status.enabled);
		setFlags(nextFlags);
		useSessionStore.setState({
			lockEnabled: status.enabled,
			locked: status.locked,
			lockWaitS: status.waitS,
			autoLock: nextFlags.autoLock,
			passkey: nextFlags.passkey,
		});
	}, []);

	const patchFlags = useCallback(
		(patch: Partial<LockFlags>): void => {
			setFlags((prev) => {
				const next = { ...prev, ...patch };
				if (isTauriRuntime()) {
					void invoke<LockStatus>("lock_set_flags", { patch: next })
						.then(applyStatus)
						.catch(() => {
							/* ignore */
						});
				}
				useSessionStore.setState({ autoLock: next.autoLock });
				return next;
			});
		},
		[applyStatus],
	);

	const patchPrivacy = useCallback((patch: Partial<PrivacyFlags>): void => {
		setPrivacy((prev) => {
			const next = { ...prev, ...patch };
			syncSettingsPatch({ security: next });
			return next;
		});
	}, []);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void (async (): Promise<void> => {
			const settings = await fetchSettings();
			if (cancelled) return;
			setPrivacy(readPrivacy((settings as { security?: unknown } | null)?.security));
			if (isTauriRuntime()) {
				try {
					const status = await invoke<LockStatus>("lock_status");
					if (cancelled) return;
					applyStatus(status);
				} catch {
					/* backend warming */
				}
			}
			setReady(true);
		})();
		return (): void => {
			cancelled = true;
		};
	}, [applyStatus]);

	// Constants
	const method: LockMethod = enabled ? "pin" : "off";
	const lockBusy = flow !== "off";
	const statusLine = enabled
		? t("settings.security.statusOn", {
				idle: autoLockShort(t, flags.autoLock),
				start: flags.lockOnStart ? t("settings.security.statusStart") : t("settings.security.statusNoStart"),
			})
		: t("settings.security.statusOff");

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
			// Probe only (unlocked) — no unlock / Forgot bypass side effects.
			const result = await invoke<{ ok: boolean; reason?: string }>("lock_os_verify");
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
		<div className="flex min-w-0 flex-col gap-8">
			<div className="flex items-end justify-between gap-4 max-md:flex-col max-md:items-start">
				<h2 className="font-heading text-[28px] leading-none font-bold tracking-[-0.02em] max-md:text-[22px]">{title}</h2>
				<p className="text-[12px] leading-snug text-muted-foreground">{t("settings.security.savesAsYouGo")}</p>
			</div>

			<SecurityBand title={t("settings.security.groupLock")} mark="鍵">
				<SettingRow title={t("settings.security.appLock")} hint={statusLine}>
					<Segmented
						aria-label={t("settings.security.appLock")}
						value={method}
						disabled={!ready || lockBusy}
						onValueChange={(next): void => {
							if (next === "pin" && !enabled) setFlow("enable-enter");
							if (next === "off" && enabled) setFlow("disable");
						}}
						options={[
							{ value: "off", label: t("settings.security.methodOff") },
							{
								value: "pin",
								label: (
									<span className="inline-flex items-center gap-1.5">
										<LockKeyIcon weight="bold" className="size-3.5" aria-hidden />
										{t("settings.security.methodPin")}
									</span>
								),
							},
						]}
					/>
				</SettingRow>
				<SecurityPinPanel flow={flow} onFlow={setFlow} onStatus={applyStatus} />
			</SecurityBand>

			<SecurityBand title={t("settings.security.groupAuto")} mark="自動">
				{!enabled ? <p className="border-b border-border/50 py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.security.lockOffGates")}</p> : null}
				<SecurityIdleCards value={flags.autoLock} disabled={!ready || !enabled} onChange={(autoLock): void => patchFlags({ autoLock })} />
				<SettingRow title={t("settings.security.lockOnStart")} hint={t("settings.security.lockOnStartHint")}>
					<Switch
						disabled={!ready || !enabled}
						checked={enabled && flags.lockOnStart}
						ariaLabel={t("settings.security.lockOnStart")}
						onCheckedChange={(next): void => patchFlags({ lockOnStart: next })}
					/>
				</SettingRow>
				<SettingRow title={t("settings.security.lockOnMinimize")} hint={t("settings.security.lockOnMinimizeHint")}>
					<Switch
						disabled={!ready || !enabled}
						checked={enabled && flags.lockOnMinimize}
						ariaLabel={t("settings.security.lockOnMinimize")}
						onCheckedChange={(next): void => patchFlags({ lockOnMinimize: next })}
					/>
				</SettingRow>
				<SettingRow title={t("settings.security.lockOnSystemLock")} hint={t("settings.security.lockOnSystemLockHint")}>
					<Switch
						disabled={!ready || !enabled}
						checked={enabled && flags.lockOnSystemLock}
						ariaLabel={t("settings.security.lockOnSystemLock")}
						onCheckedChange={(next): void => patchFlags({ lockOnSystemLock: next })}
					/>
				</SettingRow>
			</SecurityBand>

			<SecurityBand title={t("settings.security.groupUnlock")} mark="開">
				<SettingRow title={t("settings.security.passkey")} hint={t("settings.security.passkeyHint")}>
					<Switch
						disabled={!ready || !enabled}
						checked={enabled && flags.passkey}
						ariaLabel={t("settings.security.passkey")}
						onCheckedChange={(next): void => {
							setHelloResult(null);
							patchFlags({ passkey: next });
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
								{helloResult === "fail" && <p className="max-w-[42ch] text-[12.5px] text-red-700 dark:text-red-300">{helloReason || t("settings.security.tryHelloFail")}</p>}
							</div>
						)}
						<SettingRow title={t("settings.security.wrongTries")} hint={t("settings.security.wrongTriesHint")}>
							<span className="sr-only">{t("settings.security.wrongTries")}</span>
						</SettingRow>
						<div className="flex flex-wrap gap-2 py-3.5">
							<Button type="button" size="sm" onClick={(): void => void lockNow()}>
								<LockKeyIcon weight="bold" className="size-3.5" aria-hidden />
								{t("settings.security.lockNow")}
							</Button>
							<Button type="button" size="sm" variant="outline" disabled={lockBusy} onClick={(): void => setFlow("change-old")}>
								{t("settings.security.changePin")}
							</Button>
						</div>
						<p className="border-t border-border/50 py-3 text-[12px] leading-relaxed text-muted-foreground">{t("settings.security.forgotNote")}</p>
					</>
				) : (
					<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.security.lockOffGates")}</p>
				)}
			</SecurityBand>

			<SecurityBand title={t("settings.security.groupPrivacy")} mark="秘密">
				<SettingRow
					title={
						<span className="inline-flex items-center gap-1.5">
							<EyeSlashIcon weight="bold" className="size-3.5 text-muted-foreground" aria-hidden />
							{t("settings.security.incognito")}
						</span>
					}
					hint={t("settings.security.incognitoHint")}
				>
					<Switch checked={incognito} ariaLabel={t("settings.security.incognito")} onCheckedChange={setIncognito} />
				</SettingRow>
				<SettingRow title={t("settings.security.secureScreen")} hint={t("settings.security.secureScreenHint")}>
					<Switch disabled={!ready} checked={flags.secureScreen} ariaLabel={t("settings.security.secureScreen")} onCheckedChange={(next): void => patchFlags({ secureScreen: next })} />
				</SettingRow>
				<SettingRow title={t("settings.security.blurIncognito")} hint={t("settings.security.blurIncognitoHint")}>
					<Switch disabled={!ready} checked={privacy.blurIncognito} ariaLabel={t("settings.security.blurIncognito")} onCheckedChange={(next): void => patchPrivacy({ blurIncognito: next })} />
				</SettingRow>
				<SettingRow title={t("settings.security.hideIncognitoTitles")} hint={t("settings.security.hideIncognitoTitlesHint")}>
					<Switch disabled checked ariaLabel={t("settings.security.hideIncognitoTitles")} onCheckedChange={(): void => undefined} />
				</SettingRow>
			</SecurityBand>

			<SecurityBand title={t("settings.security.group18")} mark="成人">
				<SettingRow title={t("settings.security.hide18")} hint={t("settings.security.hide18Hint")}>
					<Switch disabled={!ready} checked={privacy.hide18} ariaLabel={t("settings.security.hide18")} onCheckedChange={(next): void => patchPrivacy({ hide18: next })} />
				</SettingRow>
				<div className="py-3.5">
					<div className="text-[13.5px] font-medium text-foreground">{t("settings.security.how18")}</div>
					<p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{t("settings.security.how18Hint")}</p>
				</div>
			</SecurityBand>

			<p className="text-[12px] leading-relaxed text-muted-foreground">{t("settings.security.footer")}</p>
		</div>
	);
}
