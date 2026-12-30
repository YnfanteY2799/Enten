import { languageName } from "@/components/pages/Watch/utils/words.ts";
import { fileName, SUBTITLE_LANGUAGES } from "../utils/subtitles.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { unitLabel } from "../utils/words.ts";
import Select from "@/components/ui/Select.tsx";

import type { SubtitlePick } from "../utils/season.ts";
import type { Unit } from "@/api/Library/index.ts";

type LanguageSelectProps = {
	value: string | null;
	label: string;
	/** What `null` says. Without it, that there is none. */
	none?: string;
	disabled: boolean;
	onChange: (lang: string | null) => void;
};

/** The language of one subtitle, or of all of them. */
export function LanguageSelect({ value, label, none, disabled, onChange }: LanguageSelectProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const languages = SUBTITLE_LANGUAGES.map((code) => ({ value: code, label: languageName(code, locale) })).sort((a, b) =>
		a.label.localeCompare(b.label, locale),
	);

	return (
		<Select
			value={value}
			options={languages}
			disabled={disabled}
			ariaLabel={label}
			className="shrink-0 bg-background"
			onChange={onChange}
			empty={{ label: none ?? t("series.subtitle.noLanguage"), onPick: (): void => onChange(null) }}
		/>
	);
}

type SubtitleRowProps = {
	pick: SubtitlePick;
	/** Why it did not go in. */
	why: string | null;
	disabled: boolean;
	/** The episodes it can go to. Empty when it was picked for one. */
	units: ReadonlyArray<Unit>;
	onChange: (next: SubtitlePick) => void;
};

/**
 * One subtitle that was picked: its name, its episode when there are more, and its language.
 *
 * @example
 * ```tsx
 * <SubtitleRow pick={pick} why={null} disabled={isPending} units={units} onChange={change} />
 * ```
 */
export default function SubtitleRow({ pick, why, disabled, units, onChange }: SubtitleRowProps): ReactNode {
	// State
	/** A long series has a thousand episodes, and there is a row for each: they are listed only where someone is about to choose. */
	const [near, setNear] = useState<boolean>(false);

	// Hooks
	const { t } = useIntl();

	// Constants
	const name = fileName(pick.path);
	const several = units.length > 0;
	const shown = near ? units : units.filter(({ id }) => id === pick.unitId);

	return (
		<li data-subtitle className="flex items-center gap-3 rounded-[14px] bg-foreground/4 py-2.5 pr-2.5 pl-4 max-sm:flex-col max-sm:items-stretch">
			<div className="min-w-0 flex-1">
				<p title={pick.path} className="line-clamp-2 text-[14px] font-medium wrap-anywhere">
					{name}
				</p>
				{!why && pick.unitId === null && pick.notHere !== undefined && (
					<p className="mt-0.5 text-[13px] text-muted-foreground">{t("series.subtitle.notHere", { n: pick.notHere })}</p>
				)}
				{why && (
					<p role="alert" className="mt-0.5 text-[13px] text-destructive">
						{why}
					</p>
				)}
			</div>
			<div className="flex shrink-0 gap-2">
				{several && (
					<Select
						onNear={(): void => setNear(true)}
						disabled={disabled}
						className="bg-background"
						value={pick.unitId === null ? null : String(pick.unitId)}
						ariaLabel={t("series.subtitle.episode", { name })}
						options={shown.map((unit) => ({ value: String(unit.id), label: unitLabel(unit, t) }))}
						onChange={(id): void => onChange({ ...pick, unitId: Number(id) })}
						empty={{ label: t("series.subtitle.noEpisode"), onPick: (): void => onChange({ ...pick, unitId: null }) }}
					/>
				)}
				<LanguageSelect
					value={pick.lang}
					disabled={disabled}
					label={t("series.subtitle.language", { name })}
					onChange={(lang): void => onChange({ ...pick, lang })}
				/>
			</div>
		</li>
	);
}
