import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { sectionKey, sectionKind } from "../utils/catalog.ts";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";
import Select from "@/components/ui/Select.tsx";

import type { HomeBlock, HomeBlockConfig, HomeBuilder, HomeFilter, HomeLayout } from "@/api/Home/index.ts";
import type { Source } from "@/api/Sources/index.ts";

type SectionEditorProps = {
	block: HomeBlock;
	about: string | undefined;
	/** How many match the rule before the limit, once known. */
	total: number | undefined;
	sources: ReadonlyArray<Source>;
	builder: HomeBuilder | undefined;
	onChange: (config: Partial<HomeBlockConfig>) => void;
};

/** What the docs let a section hold. */
const ITEMS = { min: 3, max: 12 } as const;

const LAYOUTS: ReadonlyArray<HomeLayout> = ["carousel", "grid", "list"];
const STATUSES = ["any", "active", "planned", "completed"] as const satisfies ReadonlyArray<HomeFilter["status"]>;
const SORTS = ["recent", "title", "year", "progress"] as const satisfies ReadonlyArray<HomeFilter["sort"]>;

const FIELD = cn(FIELD_CLASS, "h-10 w-full text-[14px]");

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }): ReactNode {
	// Hooks
	const id = useId();

	return (
		<div className="flex min-w-0 flex-col gap-2">
			<label htmlFor={id} id={`${id}-label`} className="text-[13px] font-medium text-foreground/85">
				{label}
			</label>
			{children(id)}
			{hint && <p className="text-[12.5px] text-pretty text-muted-foreground">{hint}</p>}
		</div>
	);
}

/** Text saved when you leave it or press Enter, so a name is one change and not one per letter. */
function TextField({ id, value, placeholder, onSave }: { id: string; value: string; placeholder?: string; onSave: (value: string) => void }): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	return (
		<input
			id={id}
			type="text"
			maxLength={80}
			className={FIELD}
			placeholder={placeholder}
			value={draft ?? value}
			onChange={(event): void => setDraft(event.target.value)}
			onKeyDown={(event): void => {
				if (event.key === "Enter") event.currentTarget.blur();
			}}
			onBlur={(): void => {
				if (draft !== null && draft.trim() !== value) onSave(draft.trim());
				setDraft(null);
			}}
		/>
	);
}

type RuleProps = Pick<SectionEditorProps, "builder" | "total" | "onChange"> & { filter: HomeFilter };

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
							ariaLabel={t("home.rule.genre")}
							value={filter.genre ?? null}
							empty={{ label: t("home.rule.genre.any"), onPick: () => set({ genre: undefined }) }}
							options={genres.map((value) => ({ value, label: value }))}
							onChange={(genre): void => set({ genre })}
						/>
					)}
				</Field>
				<Field label={t("home.rule.sort")}>
					{() => (
						<Select
							size="md"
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
 * Everything one section can be told: its name, layout and size, and what its kind asks for (a source, a genre, a series, a rule). Saved as
 * you change it.
 *
 * @example
 * ```tsx
 * <SectionEditor key={block.id} block={block} about="Nyaa" total={12} sources={sources} builder={builder} onChange={(config) => board.update(block.id, config)} />
 * ```
 */
export default function SectionEditor({ block, about, total, sources, builder, onChange }: SectionEditorProps): ReactNode {
	// Props
	const { type, mode, config } = block;

	// Hooks
	const t = useT();

	// Constants
	const { icon: KindIcon, mark } = sectionKind(type);
	const unnamed = sectionTitle({ type, mode, config: { ...config, title: undefined } }, about, t);
	const genres = builder?.genres ?? [];
	const seeds = builder?.seeds ?? [];

	return (
		<div className="@container flex flex-col gap-5">
			<div>
				<h2 className="flex items-center gap-2.5 font-heading text-[20px] font-semibold">
					<KindIcon aria-hidden weight="duotone" className="size-5 text-primary" />
					{t(sectionKey("block", type, mode))}
					<span aria-hidden className="text-[12px] font-normal tracking-[0.2em] text-primary">
						{mark}
					</span>
				</h2>
				<p className="mt-1.5 text-[13.5px] text-pretty text-muted-foreground">{t(sectionKey("say", type, mode))}</p>
			</div>

			{type === "source_latest" && (
				<div className="grid gap-5 @lg:grid-cols-2">
					<Field label={t("home.config.source")} hint={sources.length === 0 ? t("home.config.source.none") : undefined}>
						{() => (
							<Select
								size="md"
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
			)}

			{type === "by_genre" && (
				<Field label={t("home.config.genre")} hint={genres.length === 0 ? t("home.config.waits") : undefined}>
					{() => (
						<Select
							size="md"
							disabled={genres.length === 0}
							ariaLabel={t("home.config.genre")}
							value={config.genre ?? null}
							empty={{ label: t("home.config.genre.auto"), onPick: () => onChange({ genre: undefined }) }}
							options={genres.map((value) => ({ value, label: value }))}
							onChange={(genre): void => onChange({ genre })}
						/>
					)}
				</Field>
			)}

			{type === "because_you" && (
				<Field label={t("home.config.seed")} hint={seeds.length === 0 ? t("home.config.waits") : undefined}>
					{() => (
						<Select
							size="md"
							disabled={seeds.length === 0}
							ariaLabel={t("home.config.seed")}
							value={config.seedSeriesId === undefined ? null : String(config.seedSeriesId)}
							empty={{ label: t("home.config.seed.auto"), onPick: () => onChange({ seedSeriesId: undefined }) }}
							options={seeds.map((seed) => ({ value: String(seed.seriesId), label: seed.title }))}
							onChange={(seed): void => onChange({ seedSeriesId: Number(seed) })}
						/>
					)}
				</Field>
			)}

			<Field label={t("home.config.name")}>
				{(id) => <TextField id={id} value={config.title ?? ""} placeholder={unnamed} onSave={(title): void => onChange({ title: title || undefined })} />}
			</Field>

			<div className="flex flex-wrap gap-x-10 gap-y-5">
				{type !== "hero" && (
					<div className="flex flex-col gap-2">
						<span className="text-[13px] font-medium text-foreground/85">{t("home.config.layout")}</span>
						<Segmented
							aria-label={t("home.config.layout")}
							value={config.layout}
							options={LAYOUTS.map((value) => ({ value, label: t(`home.layout.${value}`) }))}
							onValueChange={(layout): void => onChange({ layout })}
						/>
					</div>
				)}
				<div className="flex flex-col gap-2">
					<span className="text-[13px] font-medium text-foreground/85">{t("home.config.limit")}</span>
					<NumberStepper
						step={1}
						min={ITEMS.min}
						max={ITEMS.max}
						value={config.limit}
						ariaLabel={t("home.config.limit")}
						onChange={(limit): void => onChange({ limit })}
					/>
				</div>
			</div>

			{type === "custom_filter" && <Rule filter={config.filter ?? {}} builder={builder} total={total} onChange={onChange} />}
		</div>
	);
}
