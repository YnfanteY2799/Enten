import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { EyeSlashIcon, LockKeyIcon } from "@phosphor-icons/react";
import SecurityUnlockBand from "../parts/SecurityUnlockBand.tsx";
import { lockSetFlags, lockStatus } from "@/api/Lock/index.ts";
import SecurityIdleCards from "../parts/SecurityIdleCards.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import SecurityPinPanel from "../parts/SecurityPinPanel.tsx";
import { useSessionStore } from "@/stores/sessionStore.ts";
import SecurityBand from "../parts/SecurityBand.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SettingRow from "../parts/SettingRow.tsx";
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

type SecuritySectionProps = {
	title: string;
	mark: string;
};

type LockMethod = "off" | "pin";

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
			const next = { ...flags, ...patch };
			setFlags(next);
			if (isTauriRuntime()) {
				void lockSetFlags(next)
					.then(applyStatus)
					.catch(() => {
						/* ignore */
					});
			}
			useSessionStore.setState({ autoLock: next.autoLock });
		},
		[applyStatus, flags],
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
					const status = await lockStatus();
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
				{!enabled ? (
					<p className="border-b border-border/50 py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.security.lockOffGates")}</p>
				) : null}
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

			<SecurityUnlockBand
				ready={ready}
				enabled={enabled}
				flags={flags}
				lockBusy={lockBusy}
				onPasskey={(next): void => patchFlags({ passkey: next })}
				onLockNow={(): void => void lockNow()}
				onChangePin={(): void => setFlow("change-old")}
			/>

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
					<Switch
						disabled={!ready}
						checked={flags.secureScreen}
						ariaLabel={t("settings.security.secureScreen")}
						onCheckedChange={(next): void => patchFlags({ secureScreen: next })}
					/>
				</SettingRow>
				<SettingRow title={t("settings.security.blurIncognito")} hint={t("settings.security.blurIncognitoHint")}>
					<Switch
						disabled={!ready}
						checked={privacy.blurIncognito}
						ariaLabel={t("settings.security.blurIncognito")}
						onCheckedChange={(next): void => patchPrivacy({ blurIncognito: next })}
					/>
				</SettingRow>
				<SettingRow title={t("settings.security.hideIncognitoTitles")} hint={t("settings.security.hideIncognitoTitlesHint")}>
					<Switch disabled checked ariaLabel={t("settings.security.hideIncognitoTitles")} onCheckedChange={(): void => undefined} />
				</SettingRow>
			</SecurityBand>

			<SecurityBand title={t("settings.security.group18")} mark="成人">
				<SettingRow title={t("settings.security.hide18")} hint={t("settings.security.hide18Hint")}>
					<Switch
						disabled={!ready}
						checked={privacy.hide18}
						ariaLabel={t("settings.security.hide18")}
						onCheckedChange={(next): void => patchPrivacy({ hide18: next })}
					/>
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
