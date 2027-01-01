import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { Field, TextField } from "./SectionFields.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import { NOTE_MAX } from "../utils/catalog.ts";
import { useId, type ComponentProps, type ReactNode } from "react";

import type { HomeFilter } from "@/api/Home/index.ts";
import type SectionEditor from "./SectionEditor.tsx";

type SectionAsksProps = Pick<ComponentProps<typeof SectionEditor>, "block" | "total" | "sources" | "builder" | "onChange">;

const STATUSES = ["any", "active", "planned", "completed"] as const satisfies ReadonlyArray<HomeFilter["status"]>;
const SORTS = ["recent", "title", "year", "progress"] as const satisfies ReadonlyArray<HomeFilter["sort"]>;

type RuleProps = Pick<SectionAsksProps, "builder" | "total" | "onChange"> & { filter: HomeFilter };

/** The rule of a custom section, with how many series it finds right now. */
function Rule({ filter, builder, total, onChange }: RuleProps): ReactNode {
	// Hooks
	const t = useT();
	const switchId = useId();

	// Constants
	const genres = builder?.genres ?? [];

	// Functions
	function set(patch: HomeFilter): void {
		onChange({ filter: { ...filter, ...patch } });
	}

	return (
		<div className="flex flex-col gap-5 border-t border-border/60 pt-5">
			<div className="grid gap-5 @lg:grid-cols-2">
				<Field label={t("home.rule.status")}>
					{() => (
						<Select
							size="md"
							className="w-full"
							ariaLabel={t("home.rule.status")}
							value={filter.status ?? "any"}
							options={STATUSES.map((value) => ({ value, label: t(`home.rule.status.${value}`) }))}
							onChange={(status): void => set({ status })}
						/>
					)}
				</Field>
				<Field label={t("home.rule.genre")}>
					{() => (
						<Select
							size="md"
							className="w-full"
							ariaLabel={t("home.rule.genre")}
							value={filter.genre ?? null}
							empty={{ label: t("home.rule.genre.any"), onPick: () => set({ genre: undefined }) }}
							options={genres.map((value) => ({ value, label: genreName(value, t) }))}
							onChange={(genre): void => set({ genre })}
						/>
					)}
				</Field>
				<Field label={t("home.rule.sort")}>
					{() => (
						<Select
							size="md"
							className="w-full"
							ariaLabel={t("home.rule.sort")}
							value={filter.sort ?? "recent"}
							options={SORTS.map((value) => ({ value, label: t(`home.rule.sort.${value}`) }))}
							onChange={(sort): void => set({ sort })}
						/>
					)}
				</Field>
				<Field label={t("home.rule.year")}>
					{(id) => (
						<TextField
							id={id}
							value={filter.minYear ? String(filter.minYear) : ""}
							placeholder={t("home.rule.year.any")}
							onSave={(text): void => set({ minYear: /^(19|20)\d\d$/.test(text) ? Number(text) : undefined })}
						/>
					)}
				</Field>
			</div>
			<div className="flex items-center justify-between gap-4">
				<span id={switchId} className="text-[13.5px] font-medium">
					{t("home.rule.unwatched")}
				</span>
				<Switch
					ariaLabel={t("home.rule.unwatched")}
					checked={filter.unwatchedOnly === true}
					onCheckedChange={(unwatchedOnly): void => set({ unwatchedOnly })}
				/>
			</div>
			<p role="status" className="text-[13px] text-muted-foreground tabular-nums">
				{total === undefined ? "" : t("home.rule.matches", { count: total })}
			</p>
		</div>
	);
}

/**
 * What a section asks for besides its look, by its kind: a source, a genre, a series, a rule, or what a note says.
 *
 * @example
 * ```tsx
 * <SectionAsks block={block} total={12} sources={sources} builder={builder} onChange={onChange} />
 * ```
 */
export default function SectionAsks({ block, total, sources, builder, onChange }: SectionAsksProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { type, config } = block;
	const genres = builder?.genres ?? [];
	const seeds = builder?.seeds ?? [];

	switch (type) {
		case "widget_note":
			return (
				<Field label={t("home.widget.note.field")}>
					{(id) => (
						<textarea
							// Written on Home too: what is saved there comes back here.
							key={config.note}
							id={id}
							rows={4}
							maxLength={NOTE_MAX}
							defaultValue={config.note}
							placeholder={t("home.widget.note.empty")}
							onBlur={({ target }): void => {
								if (target.value !== (config.note ?? "")) onChange({ note: target.value.trim() === "" ? undefined : target.value });
							}}
							className={cn(FIELD_CLASS, "h-auto w-full resize-y rounded-[16px] py-2.5 text-[14px] leading-relaxed")}
						/>
					)}
				</Field>
			);
		case "source_latest":
			return (
				<div className="grid gap-5 @lg:grid-cols-2">
					<Field label={t("home.config.source")} hint={sources.length === 0 ? t("home.config.source.none") : undefined}>
						{() => (
							<Select
								size="md"
								className="w-full"
								disabled={sources.length === 0}
								ariaLabel={t("home.config.source")}
								value={config.sourceId ?? null}
								empty={{ label: t("home.config.source.pick") }}
								options={sources.map((source) => ({ value: source.id, label: source.name }))}
								onChange={(sourceId): void => onChange({ sourceId })}
							/>
						)}
					</Field>
					<Field label={t("home.config.query")} hint={t("home.config.query.hint")}>
						{(id) => (
							<TextField
								id={id}
								value={config.query ?? ""}
								placeholder={t("home.config.query.any")}
								onSave={(query): void => onChange({ query: query || undefined })}
							/>
						)}
					</Field>
				</div>
			);
		case "by_genre":
			return (
				<Field label={t("home.config.genre")} hint={genres.length === 0 ? t("home.config.waits") : undefined}>
					{() => (
						<Select
							size="md"
							className="w-full"
							disabled={genres.length === 0}
							ariaLabel={t("home.config.genre")}
							value={config.genre ?? null}
							empty={{ label: t("home.config.genre.auto"), onPick: () => onChange({ genre: undefined }) }}
							options={genres.map((value) => ({ value, label: genreName(value, t) }))}
							onChange={(genre): void => onChange({ genre })}
						/>
					)}
				</Field>
			);
		case "because_you":
			return (
				<Field label={t("home.config.seed")} hint={seeds.length === 0 ? t("home.config.waits") : undefined}>
					{() => (
						<Select
							size="md"
							className="w-full"
							disabled={seeds.length === 0}
							ariaLabel={t("home.config.seed")}
							value={config.seedSeriesId === undefined ? null : String(config.seedSeriesId)}
							empty={{ label: t("home.config.seed.auto"), onPick: () => onChange({ seedSeriesId: undefined }) }}
							options={seeds.map((seed) => ({ value: String(seed.seriesId), label: seed.title }))}
							onChange={(seed): void => onChange({ seedSeriesId: Number(seed) })}
						/>
					)}
				</Field>
			);
		case "custom_filter":
			return <Rule filter={config.filter ?? {}} builder={builder} total={total} onChange={onChange} />;
		default:
			return null;
	}
}
