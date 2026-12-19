import { useSettingsSlice, type ProxyKind, type ProxyPrefs } from "@/stores/settingsStore.ts";
import type { ProxyTestResult } from "@/api/Network/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { proxySetPassword, proxyTest } from "@/api/Network/index.ts";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useRef, useState, type ReactNode } from "react";
import { settingsSet } from "@/api/Settings/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import TextField from "../TextField.tsx";

type SwitchKey = "peers" | "trackers" | "sources" | "remoteDns" | "failClosed";

const KIND_OPTIONS: Array<{ value: ProxyKind; labelKey: string }> = [
	{ value: "none", labelKey: "settings.network.proxy.kind.none" },
	{ value: "socks5", labelKey: "settings.network.proxy.kind.socks5" },
	{ value: "http", labelKey: "settings.network.proxy.kind.http" },
];

/** `socksOnly` rows ride on SOCKS5 sockets; an HTTP proxy only carries web requests. */
const SWITCH_ROWS: Array<{ key: SwitchKey; labelKey: string; hintKey: string; socksOnly: boolean }> = [
	{ key: "peers", labelKey: "settings.network.proxy.peers", hintKey: "settings.network.proxy.peersHint", socksOnly: true },
	{ key: "trackers", labelKey: "settings.network.proxy.trackers", hintKey: "settings.network.proxy.trackersHint", socksOnly: true },
	{ key: "sources", labelKey: "settings.network.proxy.sources", hintKey: "settings.network.proxy.sourcesHint", socksOnly: false },
	{ key: "remoteDns", labelKey: "settings.network.proxy.remoteDns", hintKey: "settings.network.proxy.remoteDnsHint", socksOnly: false },
	{ key: "failClosed", labelKey: "settings.network.proxy.failClosed", hintKey: "settings.network.proxy.failClosedHint", socksOnly: false },
];

function testHintFor(result: ProxyTestResult, t: ReturnType<typeof useT>): string {
	return result.ok ? t("settings.network.proxy.testOk", { ms: result.latencyMs ?? 0 }) : result.error?.message || t("settings.network.proxy.testFail");
}

/**
 * Proxy rows: kind, address, credentials, what goes through it, and a live test.
 *
 * Trap: `proxy_test` reads saved settings, not the form. Test flushes the address (and a typed password) first, awaited, so it never tests stale values.
 * The password is write-only: it goes to the keychain and the field clears.
 *
 * @example
 * ```tsx
 * <ProxyGroup />
 * ```
 */
export default function ProxyGroup(): ReactNode {
	// Refs
	const passwordWrite = useRef<Promise<unknown> | null>(null);

	// State
	const [passwordSaved, setPasswordSaved] = useState<boolean>(false);
	const [result, setResult] = useState<ProxyTestResult | null>(null);
	const [testing, setTesting] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { value: proxy, ready, patch } = useSettingsSlice("network.proxy");

	// Constants
	const off = !ready || proxy.kind === "none";
	const testHint = result ? testHintFor(result, t) : undefined;

	// Functions
	function storePassword(password: string | null): void {
		setPasswordSaved(password !== null);
		passwordWrite.current = proxySetPassword(password).catch(() => setPasswordSaved(false));
	}

	function commitUsername(username: string): void {
		patch({ username: username === "" ? null : username });
		if (username === "") storePassword(null);
	}

	async function runTest(): Promise<void> {
		setTesting(true);
		try {
			const flush: Partial<ProxyPrefs> = { host: proxy.host, port: proxy.port, username: proxy.username };
			await passwordWrite.current;
			await settingsSet({ network: { proxy: flush } });
			setResult(await proxyTest());
		} catch (error) {
			setResult({ ok: false, error: { message: ipcMessage(error, "") } });
		} finally {
			setTesting(false);
		}
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.proxy")}</SettingGroupTitle>
			<SettingRow title={t("settings.network.proxy.kind")} hint={t("settings.network.proxy.kindHint")}>
				<Segmented
					disabled={!ready}
					value={proxy.kind}
					aria-label={t("settings.network.proxy.kind")}
					onValueChange={(next): void => patch({ kind: next })}
					options={KIND_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.proxy.host")}>
				<TextField
					disabled={off}
					value={proxy.host}
					placeholder="127.0.0.1"
					onCommit={(host): void => patch({ host })}
					ariaLabel={t("settings.network.proxy.host")}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.proxy.port")}>
				<NumberStepper
					min={1}
					step={1}
					max={65535}
					disabled={off}
					value={proxy.port}
					onChange={(port): void => patch({ port })}
					ariaLabel={t("settings.network.proxy.port")}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.proxy.username")}>
				<TextField ariaLabel={t("settings.network.proxy.username")} disabled={off} value={proxy.username ?? ""} onCommit={commitUsername} />
			</SettingRow>

			<SettingRow title={t("settings.network.proxy.password")} hint={t("settings.network.proxy.passwordHint")}>
				<TextField
					type="password"
					ariaLabel={t("settings.network.proxy.password")}
					disabled={off}
					placeholder={passwordSaved ? t("settings.network.proxy.passwordSaved") : ""}
					value=""
					onCommit={storePassword}
				/>
			</SettingRow>

			{SWITCH_ROWS.map(({ key, labelKey, hintKey, socksOnly }) => (
				<SettingRow key={key} title={t(labelKey)} hint={t(hintKey)}>
					<Switch
						disabled={off || (socksOnly && proxy.kind !== "socks5")}
						checked={proxy[key]}
						ariaLabel={t(labelKey)}
						onCheckedChange={(next): void => patch({ [key]: next })}
					/>
				</SettingRow>
			))}

			<SettingRow title={t("settings.network.proxy.test")} hint={testHint}>
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="rounded-full"
					disabled={off || proxy.host === ""}
					state={testing ? "loading" : "idle"}
					loadingText={t("settings.network.proxy.testing")}
					onClick={(): void => void runTest()}
				>
					{t("settings.network.proxy.test")}
				</Button>
			</SettingRow>
		</>
	);
}
