import { AUDIO_FILTERS, SUBS_FILTERS, type SearchFilters } from "@/api/Search/index.ts";
import { ClosedCaptioningIcon, SpeakerHighIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LangSelectProps<T extends string> = {
	icon: ReactNode;
	label: string;
	any: string;
	value: T | null;
	options: ReadonlyArray<T>;
	optionLabel: (value: T) => string;
	onChange: (value: T | null) => void;
};

/** A chip that opens a list: audio or subtitles. Reads as the chips beside it; filled when set. */
function LangSelect<T extends string>({ icon, label, any, value, options, optionLabel, onChange }: LangSelectProps<T>): ReactNode {
	return (
		<label
			title={label}
			className={cn(
				"inline-flex h-8 items-center gap-1 rounded-full border pl-2.5 text-[13px] whitespace-nowrap transition-colors focus-within:ring-2 focus-within:ring-ring/50",
				value !== null
					? "border-primary/35 bg-primary/12 font-medium text-foreground"
					: "border-border/70 bg-card/75 text-foreground/75 hover:border-border hover:text-foreground",
			)}
		>
			{icon}
			<Select
				value={value}
				ariaLabel={label}
				onChange={onChange}
				empty={{ label: any, onPick: (): void => onChange(null) }}
				options={options.map((option) => ({ value: option, label: optionLabel(option) }))}
				className="field-sizing-content h-full appearance-none rounded-none border-0 bg-transparent pr-3 pl-0.5 text-inherit"
			/>
		</label>
	);
}

type LanguageFiltersProps = {
	mode: Mode;
	filters: SearchFilters;
	onChange: (next: SearchFilters) => void;
};

/**
 * What it is spoken and written in. Audio is anime only; for manga the subtitle list is the translation's language.
 *
 * @example
 * ```tsx
 * <LanguageFilters mode="anime" filters={filters} onChange={setFilters} />
 * ```
 */
export default function LanguageFilters({ mode, filters, onChange }: LanguageFiltersProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			{mode === "anime" && (
				<LangSelect
					icon={<SpeakerHighIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />}
					label={t("search.lang.audio")}
					any={t("search.filters.audio.any")}
					value={filters.audio ?? null}
					options={AUDIO_FILTERS}
					optionLabel={(value): string => t(`search.filters.audio.${value}`)}
					onChange={(audio): void => onChange({ ...filters, audio })}
				/>
			)}
			<LangSelect
				icon={<ClosedCaptioningIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />}
				label={t(mode === "anime" ? "search.lang.subs" : "search.lang.translation")}
				any={t(mode === "anime" ? "search.filters.subs.any" : "search.filters.translation.any")}
				value={filters.subs ?? null}
				options={SUBS_FILTERS}
				optionLabel={(value): string => t(`search.filters.subs.${value}`)}
				onChange={(subs): void => onChange({ ...filters, subs })}
			/>
		</>
	);
}
