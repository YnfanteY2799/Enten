import { BATCHES, CODECS, RESOLUTIONS, SEEDERS, SUBS } from "../../utils/prefs.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { groupName, waitText } from "../../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Select from "@/components/ui/Select.tsx";
import WordsField from "./WordsField.tsx";
import GroupOrder from "./GroupOrder.tsx";

import type { ReleasePrefs } from "@/api/Rules/index.ts";
import type { ReactNode } from "react";

export type PrefsProps = {
	prefs: ReleasePrefs;
	/** The defaults of the mode, for a series: what it leaves open says what counts instead. `null`: these are the defaults. */
	base: ReleasePrefs | null;
	onChange: (next: Partial<ReleasePrefs>) => void;
};

type Choice = { value: string; label: string };

/** The groups in order, and how it has to look. What most rules are about. */
export function MainPrefs({ prefs, base, onChange, known }: PrefsProps & { known?: ReadonlyArray<string> }): ReactNode {
	const { mode, groups } = prefs;

	// Hooks
	const t = useT();

	// Functions
	function groupsEmpty(): string {
		if (!base || base.groups.length === 0) return t("rules.group.none");
		const list = base.groups.map(({ name, afterMin }) => (afterMin > 0 ? `${groupName(name, t)} (${waitText(afterMin, t)})` : groupName(name, t)));
		return t("rules.group.follows", { list: list.join(", ") });
	}

	return (
		<>
			<section className="border-b border-border/50 py-3.5">
				<h3 className="text-[13.5px] font-medium">{t("rules.groups")}</h3>
				<p className="mt-0.5 mb-3 text-[12px] leading-snug text-pretty text-muted-foreground">{t("rules.groups.hint")}</p>
				<GroupOrder groups={groups} known={known} empty={groupsEmpty()} onChange={(next): void => onChange({ groups: next })} />
			</section>
			<Pick
				title={t("rules.quality", { mode })}
				value={prefs.resolution}
				base={base ? (base.resolution ?? "any") : undefined}
				options={[{ value: "any", label: t("rules.any") }, ...RESOLUTIONS[mode].map((value) => ({ value, label: t("rules.quality.value", { value }) }))]}
				onChange={(resolution): void => onChange({ resolution })}
			/>
			{mode === "anime" && (
				<Pick
					title={t("rules.audio")}
					value={prefs.audio}
					base={base ? (base.audio ?? "any") : undefined}
					options={(["any", "jp", "dual"] as const).map((value) => ({ value, label: t(`rules.audio.${value}`) }))}
					onChange={(audio): void => onChange({ audio })}
				/>
			)}
			<Pick
				title={t("rules.subs", { mode })}
				value={prefs.subLang}
				base={base ? (base.subLang ?? "any") : undefined}
				options={[
					{ value: "any", label: t("rules.any") },
					...SUBS.filter((value) => mode === "anime" || value !== "multi").map((value) => ({ value, label: t(`search.filters.subs.${value}`) })),
				]}
				onChange={(subLang): void => onChange({ subLang })}
			/>
		</>
	);
}

const onOff = (value: boolean | null): "on" | "off" | null => (value === null ? null : value ? "on" : "off");

/** Of anime only: how the video is packed. */
function CodecPrefs({ prefs, base, onChange }: PrefsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const codecs = CODECS.map((value) => ({ value, label: value }));

	return (
		<>
			<Pick
				title={t("rules.codec.in")}
				value={prefs.codecInclude}
				none={base?.codecInclude ? undefined : t("rules.any")}
				base={base?.codecInclude ?? undefined}
				options={codecs}
				onChange={(codecInclude): void => onChange({ codecInclude })}
			/>
			<Pick
				title={t("rules.codec.out")}
				value={prefs.codecExclude}
				none={base?.codecExclude ? undefined : t("rules.none")}
				base={base?.codecExclude ?? undefined}
				options={codecs}
				onChange={(codecExclude): void => onChange({ codecExclude })}
			/>
		</>
	);
}

/** When a release that is here already may be replaced by a better one. */
function UpgradePrefs({ prefs, onChange }: Omit<PrefsProps, "base">): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<SwitchRow
				title={t("rules.better.v2")}
				hint={t("rules.better.v2.hint")}
				checked={prefs.upgradeV2}
				onChange={(upgradeV2): void => onChange({ upgradeV2 })}
			/>
			<SwitchRow
				title={t("rules.better.group")}
				hint={t("rules.better.group.hint")}
				checked={prefs.upgradeGroup}
				onChange={(upgradeGroup): void => onChange({ upgradeGroup })}
			/>
			{(prefs.upgradeV2 || prefs.upgradeGroup) && (
				<StepperRow
					min={1}
					max={336}
					step={1}
					unit="h"
					value={prefs.upgradeWindowH}
					title={t("rules.better.hours")}
					hint={t("rules.better.hours.hint")}
					onChange={(upgradeWindowH): void => onChange({ upgradeWindowH })}
				/>
			)}
			{prefs.mode === "anime" && (
				<SwitchRow
					title={t("rules.better.bd")}
					hint={t("rules.better.bd.hint")}
					checked={prefs.upgradeBd}
					onChange={(upgradeBd): void => onChange({ upgradeBd })}
				/>
			)}
		</>
	);
}

/** Everything else about a release. */
export function MorePrefs({ prefs, base, onChange }: PrefsProps): ReactNode {
	const { mode } = prefs;

	// Hooks
	const t = useT();

	// Constants
	const word = t("rules.words.add");
	const usual = (words: ReadonlyArray<string> = []): string | undefined => (words.length > 0 ? t("rules.follows", { value: words.join(", ") }) : undefined);

	return (
		<>
			{mode === "anime" && <CodecPrefs prefs={prefs} base={base} onChange={onChange} />}
			<WordsField
				placeholder={word}
				words={prefs.wordsIn}
				label={t("rules.words.in")}
				hint={usual(base?.wordsIn)}
				onChange={(wordsIn): void => onChange({ wordsIn })}
			/>
			<WordsField
				placeholder={word}
				words={prefs.wordsOut}
				label={t("rules.words.out")}
				hint={usual(base?.wordsOut)}
				onChange={(wordsOut): void => onChange({ wordsOut })}
			/>
			<Pick
				title={t("rules.seeders")}
				hint={t("rules.seeders.hint")}
				value={prefs.minSeeders === null ? null : String(prefs.minSeeders)}
				none={base?.minSeeders ? undefined : t("rules.any")}
				base={base?.minSeeders ? String(base.minSeeders) : undefined}
				options={withValue(
					SEEDERS.map((value) => ({ value, label: value })),
					prefs.minSeeders,
				)}
				onChange={(value): void => onChange({ minSeeders: value === null ? null : Number(value) })}
			/>
			<Pick
				title={t("rules.trusted")}
				hint={t("rules.trusted.hint")}
				value={onOff(prefs.trustedOnly)}
				base={base ? (onOff(base.trustedOnly) ?? "off") : undefined}
				fallback="off"
				options={(["on", "off"] as const).map((value) => ({ value, label: t(`rules.${value}`) }))}
				onChange={(value): void => onChange({ trustedOnly: value === null ? null : value === "on" })}
			/>
			<Pick
				title={t("rules.batches", { mode })}
				hint={t("rules.batches.hint", { mode })}
				value={prefs.batches}
				base={base ? (base.batches ?? "never") : undefined}
				fallback="never"
				options={BATCHES.map((value) => ({ value, label: t(`rules.batches.${value}`) }))}
				onChange={(batches): void => onChange({ batches })}
			/>
			{mode === "manga" && base && (
				<Pick
					title={t("rules.volumes")}
					hint={t("rules.volumes.hint")}
					none={t("rules.volumes.follows")}
					value={onOff(prefs.preferVolumes)}
					options={(["on", "off"] as const).map((value) => ({ value, label: t(`rules.${value}`) }))}
					onChange={(value): void => onChange({ preferVolumes: value === null ? null : value === "on" })}
				/>
			)}
			<UpgradePrefs prefs={prefs} onChange={onChange} />
		</>
	);
}

/** A number that is set and not among the usual ones is there too. */
function withValue(options: Array<Choice>, value: number | null): Array<Choice> {
	if (value === null || options.some((option) => Number(option.value) === value)) return options;
	return [...options, { value: String(value), label: String(value) }].sort((a, b) => Number(a.value) - Number(b.value));
}

type PickProps<T extends string> = {
	title: string;
	hint?: string;
	value: T | null;
	options: ReadonlyArray<{ value: T; label: string }>;
	/** What the defaults say, for a series. */
	base?: string;
	/** The words for "nothing set", when the defaults have nothing to say about it. */
	none?: string;
	/** What nothing set means among the defaults. Without it: the first option. */
	fallback?: T;
	onChange: (value: T | null) => void;
};

function Pick<T extends string>({ title, hint, value, options, base, none, fallback, onChange }: PickProps<T>): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const follows = base !== undefined ? t("rules.usual", { value: options.find((option) => option.value === base)?.label ?? base }) : none;

	return (
		<SettingRow title={title} hint={hint}>
			<Select
				ariaLabel={title}
				options={options}
				className="max-w-60"
				onChange={onChange}
				value={value ?? (follows === undefined ? (fallback ?? options[0]?.value ?? null) : null)}
				empty={follows === undefined ? undefined : { label: follows, onPick: (): void => onChange(null) }}
			/>
		</SettingRow>
	);
}
