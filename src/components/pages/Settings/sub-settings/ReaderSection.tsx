import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingSection from "../parts/SettingSection.tsx";
import { useReaderStore } from "@/stores/readerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * Settings → Reader: the program chapters open in (D-96).
 *
 * ponytail: mode, direction, fit and tap zones come with Enten's own reader (M10).
 *
 * @example
 * ```tsx
 * <ReaderSection title="Reader" mark="読書" />
 * ```
 */
export default function ReaderSection({ title, mark }: { title: string; mark: string }): ReactNode {
	// Hooks
	const t = useT();
	const { value: reader, ready } = useSettingsSlice("reader.external");

	// Constants
	const opensWith = reader.kind === "system" ? t("reader.system") : reader.kind === "none" ? t("reader.setting.none") : reader.path;

	return (
		<SettingSection title={title} mark={mark}>
			<SettingRow title={t("reader.setting")} hint={<span className="wrap-anywhere">{opensWith}</span>}>
				<Button
					type="button"
					data-reader-pick
					variant="outline"
					disabled={!ready}
					className="h-9 rounded-full px-4 text-[13px]"
					onClick={(): void => useReaderStore.setState({ picking: { target: null, lost: false } })}
				>
					{t(reader.kind === "none" ? "reader.setting.pick" : "settings.playback.program.change")}
				</Button>
			</SettingRow>
			<p className="py-4 text-[13px] leading-relaxed text-muted-foreground">{t("settings.reader.stub")}</p>
		</SettingSection>
	);
}
