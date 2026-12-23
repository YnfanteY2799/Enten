import useUndoableSlice, { type ShownChange } from "@/utils/hooks/useUndoableSlice.ts";
import type { CheckEvery, SearchMode, SourcesLang } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Fragment, type ReactNode } from "react";
import SegmentedRow from "./SegmentedRow.tsx";
import StepperRow from "./StepperRow.tsx";
import SwitchRow from "./SwitchRow.tsx";

export type SourceSetting = "searchMode" | "timeout" | "checkEvery" | "lang" | "rate" | "autoUpdate";

const SEARCH_MODES: ReadonlyArray<SearchMode> = ["all", "ordered"];
const CHECK_EVERY: ReadonlyArray<CheckEvery> = ["15m", "1h", "6h", "never"];
const LANGS: ReadonlyArray<SourcesLang> = ["any", "en", "es", "ja"];

type SourceSettingRowsProps = {
	show: ReadonlyArray<SourceSetting>;
	/** Each change shows an undo toast (the Sources page gear sheet, F89). */
	undoable?: boolean;
};

/**
 * Rows for the six `sources.*` keys (`sources-page.md` §10), in the order asked for. The Sources page gear sheet and Settings → Sources & sync
 * use it, so a change in one shows in the other.
 *
 * Trap: `timeout` is clamped by the backend to 2–30 s and `rate` to 1–10; the steppers mirror that. A new `checkEvery` applies within a minute.
 *
 * @example
 * ```tsx
 * <SourceSettingRows show={["searchMode", "timeout"]} undoable />
 * ```
 */
export default function SourceSettingRows({ show, undoable = false }: SourceSettingRowsProps): ReactNode {
	// Hooks
	const t = useT();
	const { value: sources, ready, patch } = useUndoableSlice("sources", undoable);

	// Functions
	function row(name: SourceSetting): ReactNode {
		const key = `settings.sources.${name}`;
		const text = { title: t(key), hint: t(`${key}Hint`), disabled: !ready };
		const option = (value: string): ShownChange => ({ name: text.title, value: t(`${key}.${value}`) });

		switch (name) {
			case "searchMode":
				return (
					<SegmentedRow
						{...text}
						value={sources.searchMode}
						onChange={(searchMode): void => patch({ searchMode }, option(searchMode))}
						options={SEARCH_MODES.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "timeout":
				return (
					<StepperRow
						{...text}
						unit="s"
						min={2}
						max={30}
						step={1}
						value={sources.timeout}
						onChange={(timeout): void => patch({ timeout }, { name: text.title, value: `${timeout} s` })}
					/>
				);
			case "checkEvery":
				return (
					<SegmentedRow
						{...text}
						value={sources.checkEvery}
						onChange={(checkEvery): void => patch({ checkEvery }, option(checkEvery))}
						options={CHECK_EVERY.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "lang":
				return (
					<SegmentedRow
						{...text}
						value={sources.lang}
						onChange={(lang): void => patch({ lang }, option(lang))}
						options={LANGS.map((value) => ({ value, label: t(`${key}.${value}`) }))}
					/>
				);
			case "rate":
				return (
					<StepperRow
						{...text}
						unit="/s"
						min={1}
						max={10}
						step={1}
						value={sources.rate}
						onChange={(rate): void => patch({ rate }, { name: text.title, value: `${rate}/s` })}
					/>
				);
			case "autoUpdate":
				return (
					<SwitchRow
						{...text}
						checked={sources.autoUpdate}
						onChange={(autoUpdate): void => patch({ autoUpdate }, { name: text.title, value: t(autoUpdate ? "undo.on" : "undo.off") })}
					/>
				);
		}
	}

	return show.map((name) => <Fragment key={name}>{row(name)}</Fragment>);
}
