import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { SourcePrefs } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceSheetPrefsProps = {
	mode: Mode;
	hide18: boolean;
	disabled: boolean;
	prefs: SourcePrefs;
	onChange: (next: SourcePrefs) => void;
};

const USE_OPTIONS = [
	{ value: "both", label: "Both" },
	{ value: "search", label: "Search" },
	{ value: "auto", label: "Auto-download" },
] as const;

const LANG_OPTIONS = [
	{ value: "any", label: "Any" },
	{ value: "ja", label: "日本語" },
	{ value: "en", label: "English" },
	{ value: "es", label: "Español" },
] as const;

const SEEDER_OPTIONS = [
	{ value: "0", label: "0" },
	{ value: "1", label: "1" },
	{ value: "5", label: "5" },
	{ value: "25", label: "25" },
] as const;

const ANIME_QUALITY = [
	{ value: "4K", label: "4K" },
	{ value: "any", label: "Any" },
	{ value: "720p", label: "720p" },
	{ value: "1080p", label: "1080p" },
] as const;

const MANGA_QUALITY = [
	{ value: "any", label: "Any" },
	{ value: "scans", label: "Scans" },
	{ value: "digital", label: "Digital" },
] as const;

/**
 * F86 sheet prefs: use / pin / language / quality / groups / seeders / 18+ / rate.
 * Move titles stays out until F87 IPC lands.
 */
export default function SourceSheetPrefs(props: SourceSheetPrefsProps): ReactNode {
	// Props
	const { prefs, mode, hide18, disabled, onChange } = props;

	// Hooks
	const t = useT();
	const defaults = useSettingsSlice("sources").value;

	// Constants
	const qualityOptions = mode === "manga" ? MANGA_QUALITY : ANIME_QUALITY;
	const nsfwLocked = hide18;
	const choices = prefs.categoryChoices ?? [];
	/** What Search asks while nothing is picked: the manifest's default, else its first. */
	const fallback = choices.find((choice) => choice.default) ?? choices[0];

	// Functions
	function patch(partial: Partial<SourcePrefs>): void {
		onChange({ ...prefs, ...partial });
	}

	function toggleCategory(id: string): void {
		const picked = prefs.categories.includes(id) ? prefs.categories.filter((one) => one !== id) : [...prefs.categories, id];
		// Kept in the manifest's order, like the backend stores them.
		patch({ categories: choices.map((choice) => choice.id).filter((one) => picked.includes(one)) });
	}

	return (
		<div className="flex flex-col gap-5">
			<section className="space-y-3">
				<div className="text-[14px] font-medium">{t("sources.sheet.prefs.useFor")}</div>
				<Segmented
					size="sm"
					disabled={disabled}
					value={prefs.useFor}
					options={[...USE_OPTIONS]}
					aria-label={t("sources.sheet.prefs.useFor")}
					onValueChange={(next): void => patch({ useFor: next })}
				/>
				<div className="flex items-center justify-between gap-3">
					<div>
						<div className="text-[14px] font-medium">{t("sources.sheet.prefs.pin")}</div>
						<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.prefs.pinHint")}</p>
					</div>
					<Switch checked={prefs.pin} disabled={disabled} ariaLabel={t("sources.sheet.prefs.pin")} onCheckedChange={(next): void => patch({ pin: next })} />
				</div>
			</section>

			<section className="space-y-3">
				<div className="text-[14px] font-medium">{t("sources.sheet.prefs.lang")}</div>
				<Segmented
					size="sm"
					value={prefs.lang}
					disabled={disabled}
					options={[...LANG_OPTIONS]}
					aria-label={t("sources.sheet.prefs.lang")}
					onValueChange={(next): void => patch({ lang: next })}
				/>
				{prefs.lang === "any" && defaults.lang !== "any" && (
					<p className="-mt-1 text-[12.5px] text-muted-foreground">
						{t("sources.sheet.prefs.langFollows", { lang: t(`settings.sources.lang.${defaults.lang}`) })}
					</p>
				)}
				<div className="text-[14px] font-medium">{t("sources.sheet.prefs.quality")}</div>
				<Segmented
					size="sm"
					disabled={disabled}
					value={prefs.quality}
					options={[...qualityOptions]}
					aria-label={t("sources.sheet.prefs.quality")}
					onValueChange={(next): void => patch({ quality: next })}
				/>
				<div>
					<div className="mb-1.5 text-[14px] font-medium">{t("sources.sheet.prefs.groups")}</div>
					<Input
						value={prefs.groups.join(", ")}
						isDisabled={disabled}
						placeholder={t("sources.sheet.prefs.groupsPlaceholder")}
						aria-label={t("sources.sheet.prefs.groups")}
						onValueChange={(value): void =>
							patch({
								groups: value
									.split(",")
									.map((part) => part.trim())
									.filter(Boolean),
							})
						}
					/>
				</div>
				{choices.length > 1 && (
					<div data-test="sheet-categories">
						<div className="mb-1.5 text-[14px] font-medium">{t("sources.sheet.prefs.categories")}</div>
						<div className="flex flex-wrap gap-1.5">
							{choices.map((choice) => {
								const on = prefs.categories.includes(choice.id);
								return (
									<button
										key={choice.id}
										type="button"
										disabled={disabled}
										aria-pressed={on}
										onClick={(): void => toggleCategory(choice.id)}
										className={cn(
											"h-8 rounded-full px-3 text-[12.5px] font-medium ring-1 transition-colors disabled:opacity-50",
											on
												? "bg-primary text-primary-foreground ring-primary"
												: "bg-foreground/[0.03] text-foreground/80 ring-border/70 hover:bg-foreground/[0.06]",
										)}
									>
										{choice.label}
									</button>
								);
							})}
						</div>
						<p className="mt-1.5 text-[12.5px] text-muted-foreground">
							{prefs.categories.length === 0
								? t("sources.sheet.prefs.categoriesNone", { label: fallback?.label ?? "" })
								: t("sources.sheet.prefs.categoriesSome", { count: prefs.categories.length })}
						</p>
					</div>
				)}
			</section>

			<section className="space-y-3">
				<div className="flex items-center justify-between gap-3">
					<div>
						<div className="text-[14px] font-medium">{t("sources.sheet.prefs.trusted")}</div>
						<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.prefs.trustedHint")}</p>
					</div>
					<Switch
						checked={prefs.trustedOnly}
						disabled={disabled}
						ariaLabel={t("sources.sheet.prefs.trusted")}
						onCheckedChange={(next): void => patch({ trustedOnly: next })}
					/>
				</div>
				<div className="text-[14px] font-medium">{t("sources.sheet.prefs.seeders")}</div>
				<Segmented
					aria-label={t("sources.sheet.prefs.seeders")}
					size="sm"
					disabled={disabled}
					value={String(prefs.minSeeders)}
					onValueChange={(next): void => patch({ minSeeders: Number(next) || 0 })}
					options={[...SEEDER_OPTIONS]}
				/>
				<div className="flex items-center justify-between gap-3">
					<div>
						<div className="text-[14px] font-medium">{t("sources.sheet.prefs.nsfw")}</div>
						<p className="text-[12.5px] text-muted-foreground">{nsfwLocked ? t("sources.sheet.prefs.nsfwLocked") : t("sources.sheet.prefs.nsfwHint")}</p>
					</div>
					<Switch
						checked={prefs.allowNsfw && !nsfwLocked}
						disabled={disabled || nsfwLocked}
						ariaLabel={t("sources.sheet.prefs.nsfw")}
						onCheckedChange={(next): void => patch({ allowNsfw: next })}
					/>
				</div>
				<div>
					<div className="mb-1.5 text-[14px] font-medium">{t("sources.sheet.prefs.rate")}</div>
					<Input
						type="number"
						min={1}
						max={10}
						isDisabled={disabled}
						value={prefs.rateRps === null || prefs.rateRps === undefined ? "" : String(prefs.rateRps)}
						placeholder={t("sources.sheet.prefs.ratePlaceholder")}
						aria-label={t("sources.sheet.prefs.rate")}
						onValueChange={(value): void => {
							if (!value.trim()) {
								patch({ rateRps: null });
								return;
							}
							const n = Number(value);
							if (!Number.isFinite(n)) return;
							patch({ rateRps: Math.min(10, Math.max(1, Math.round(n))) });
						}}
					/>
					<p className="mt-1.5 text-[12.5px] text-muted-foreground">
						{prefs.rateRps === null || prefs.rateRps === undefined
							? t("sources.sheet.prefs.rateFollows", { rate: defaults.rate })
							: t("sources.sheet.prefs.rateOwn")}
					</p>
				</div>
			</section>
		</div>
	);
}
