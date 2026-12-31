import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingSection from "../parts/SettingSection.tsx";
import { useReaderStore } from "@/stores/readerStore.ts";
import { NOVEL_CHOICES } from "@/components/pages/Read/novel/utils/look.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Select from "@/components/ui/Select.tsx";

import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

const FITS: ReadonlyArray<ReaderPrefs["fit"]> = ["smart", "page", "width", "original"];
const GROUNDS: ReadonlyArray<ReaderPrefs["background"]> = ["black", "ink", "paper", "white", "theme"];

/**
 * Settings → Reader: Enten's own reader and how it shows a book (F8), and the program for what it does not read (D-96).
 *
 * @example
 * ```tsx
 * <ReaderSection title="Reader" mark="読書" />
 * ```
 */
export default function ReaderSection({ title, mark }: { title: string; mark: string }): ReactNode {
	// Hooks
	const t = useT();
	const { value: reader, ready, patch } = useSettingsSlice("reader");
	const { value: external } = useSettingsSlice("reader.external");

	// Constants
	const { builtin } = reader;
	const opensWith = external.kind === "system" ? t("reader.system") : external.kind === "none" ? t("reader.setting.none") : external.path;

	return (
		<SettingSection title={title} mark={mark}>
			<SwitchRow
				checked={builtin}
				disabled={!ready}
				title={t("settings.reader.builtin")}
				hint={t(builtin ? "settings.reader.builtin.hint" : "settings.reader.builtin.off")}
				onChange={(on): void => patch({ builtin: on })}
			/>
			<SettingRow
				title={t(builtin ? "settings.reader.outside" : "reader.setting")}
				hint={
					<>
						<span className="block wrap-anywhere">{opensWith}</span>
						{builtin && <span className="mt-0.5 block">{t("settings.reader.outside.hint")}</span>}
					</>
				}
			>
				<Button
					type="button"
					data-reader-pick
					variant="outline"
					disabled={!ready}
					className="h-9 rounded-full px-4 text-[13px]"
					onClick={(): void => useReaderStore.setState({ picking: { target: null, lost: false } })}
				>
					{t(external.kind === "none" ? "reader.setting.pick" : "settings.playback.program.change")}
				</Button>
			</SettingRow>
			{builtin && (
				<>
					<SettingGroupTitle>{t("settings.reader.pages")}</SettingGroupTitle>
					<SegmentedRow
						disabled={!ready}
						value={reader.direction}
						title={t("reader.direction")}
						hint={t("settings.reader.direction.hint")}
						onChange={(direction): void => patch({ direction })}
						options={(["auto", "rtl", "ltr"] as const).map((value) => ({ value, label: t(`settings.reader.direction.${value}`) }))}
					/>
					<SegmentedRow
						disabled={!ready}
						value={reader.spreads}
						title={t("reader.spreads.label")}
						hint={t("settings.reader.spreads.hint")}
						onChange={(spreads): void => patch({ spreads })}
						options={(["auto", "single", "double"] as const).map((value) => ({ value, label: t(`reader.spreads.${value}`) }))}
					/>
					<SettingRow title={t("reader.fit")} hint={t(`settings.reader.fit.${reader.fit}Hint`)}>
						<Select
							value={reader.fit}
							disabled={!ready}
							ariaLabel={t("reader.fit")}
							onChange={(fit): void => patch({ fit })}
							options={FITS.map((value) => ({ value, label: t(`reader.fit.${value}`) }))}
						/>
					</SettingRow>
					<SettingRow title={t("reader.background")}>
						<Select
							disabled={!ready}
							value={reader.background}
							ariaLabel={t("reader.background")}
							onChange={(background): void => patch({ background })}
							options={GROUNDS.map((value) => ({ value, label: t(`reader.background.${value}`) }))}
						/>
					</SettingRow>
					<SwitchRow
						disabled={!ready}
						checked={reader.edges}
						title={t("reader.edges")}
						hint={t("reader.edges.hint")}
						onChange={(edges): void => patch({ edges })}
					/>
					<StepperRow
						unit="%"
						min={50}
						max={100}
						step={5}
						disabled={!ready}
						value={reader.readAt}
						title={t("settings.reader.readAt")}
						hint={t("settings.reader.readAt.hint")}
						onChange={(readAt): void => patch({ readAt })}
					/>
					<SwitchRow
						disabled={!ready}
						checked={reader.timeEstimate}
						title={t("settings.reader.time")}
						hint={t("settings.reader.time.hint")}
						onChange={(timeEstimate): void => patch({ timeEstimate })}
					/>
					<SwitchRow
						disabled={!ready}
						checked={reader.readWhileDownloading}
						title={t("settings.reader.stream")}
						hint={t("settings.reader.stream.hint")}
						onChange={(readWhileDownloading): void => patch({ readWhileDownloading })}
					/>
					<SettingGroupTitle>{t("settings.reader.novel")}</SettingGroupTitle>
					{NOVEL_CHOICES.map(([key, values]) => (
						<SegmentedRow<string>
							key={key}
							disabled={!ready}
							value={reader.novel[key]}
							title={t(`reader.novel.${key}`)}
							hint={key === "theme" || key === "flow" ? t(`settings.reader.novel.${key}.hint`) : undefined}
							onChange={(value): void => patch({ novel: { ...reader.novel, [key]: value } })}
							options={values.map((value) => ({ value, label: t(`reader.novel.${key}.${value}`) }))}
						/>
					))}
					<SettingGroupTitle>{t("settings.reader.auto")}</SettingGroupTitle>
					<StepperRow
						unit="%"
						min={1}
						max={40}
						step={1}
						disabled={!ready}
						value={reader.autoScrollSpeed}
						title={t("settings.reader.auto.speed")}
						hint={t("settings.reader.auto.speed.hint")}
						onChange={(autoScrollSpeed): void => patch({ autoScrollSpeed })}
					/>
					<StepperRow
						min={3}
						max={120}
						step={1}
						disabled={!ready}
						value={reader.autoTurnSeconds}
						title={t("settings.reader.auto.turn")}
						unit={t("settings.reader.auto.turn.unit")}
						hint={t("settings.reader.auto.turn.hint")}
						onChange={(autoTurnSeconds): void => patch({ autoTurnSeconds })}
					/>
				</>
			)}
		</SettingSection>
	);
}
