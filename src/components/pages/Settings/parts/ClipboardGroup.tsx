import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { clipboardWatch } from "@/api/Desktop/index.ts";

import SettingGroupTitle from "./SettingGroupTitle.tsx";
import SettingRow from "./SettingRow.tsx";

function readClipboardFlag(settings: unknown): boolean {
	if (!settings || typeof settings !== "object") return false;
	const intake = (settings as Record<string, unknown>).intake;
	if (!intake || typeof intake !== "object") return false;
	const clipboard = (intake as Record<string, unknown>).clipboard;
	return clipboard === true;
}

/**
 * Settings → General → Clipboard magnets (F106). Off by default; nothing is stored.
 *
 * @example
 * ```tsx
 * <ClipboardGroup />
 * ```
 */
export default function ClipboardGroup(): ReactNode {
	// State
	const [enabled, setEnabled] = useState<boolean>(false);
	const [ready, setReady] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Memoized Functions
	const onToggle = useCallback((next: boolean): void => {
		setEnabled(next);
		syncSettingsPatch({ intake: { clipboard: next } });
		if (isTauriRuntime()) {
			void clipboardWatch(next).catch(() => {
				/* ignore */
			});
		}
	}, []);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			setEnabled(readClipboardFlag(settings));
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return (
		<>
			<SettingGroupTitle>{t("settings.general.group.clipboard")}</SettingGroupTitle>
			<SettingRow title={t("settings.general.clipboard")} hint={t("settings.general.clipboardHint")}>
				<Switch disabled={!ready} checked={enabled} ariaLabel={t("settings.general.clipboard")} onCheckedChange={onToggle} />
			</SettingRow>
		</>
	);
}
