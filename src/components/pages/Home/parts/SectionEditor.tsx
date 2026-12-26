import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { isWidget, layoutsFor, LIMIT, NOTE_MAX, sectionKey, sectionKind } from "../utils/catalog.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";
import Select from "@/components/ui/Select.tsx";
import EntrancePicks from "./EntrancePicks.tsx";
import WidthPicks from "./WidthPicks.tsx";
import CardStyles from "./CardStyles.tsx";

import type { HomeBlock, HomeBlockConfig, HomeBuilder, HomeFilter } from "@/api/Home/index.ts";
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

const AMOUNTS: ReadonlyArray<number> = Array.from({ length: LIMIT.max - LIMIT.min + 1 }, (_, index) => index + LIMIT.min);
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
				// Enter also picks a word while Japanese is being typed: that one is not the end.
				if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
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
	const { mark } = sectionKind(type);
	const widget = isWidget(type);
	const hidden = config.hidden === true;
	const ShownIcon = hidden ? EyeSlashIcon : EyeIcon;
	// An older layout may hold another number: it stays until you change it.
	const amounts = AMOUNTS.includes(config.limit) ? AMOUNTS : [...AMOUNTS, config.limit].sort((a, b) => a - b);
	const unnamed = sectionTitle({ type, mode, config: { ...config, title: undefined } }, about, t);
	const genres = builder?.genres ?? [];
	const seeds = builder?.seeds ?? [];

	return (
		<div className="@container flex flex-col gap-5">
			<div>
				<h2 className="flex items-center gap-2.5 font-heading text-[20px] font-semibold">
					{t(sectionKey("block", type, mode))}
					<span aria-hidden className="text-[12px] font-normal tracking-[0.2em] text-primary">
						{mark}
					</span>
				</h2>
				<p className="mt-1.5 text-[13.5px] text-pretty text-muted-foreground">{t(sectionKey("say", type, mode))}</p>
			</div>

			<div className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
				<div className={widget ? "col-span-full" : "col-span-2"}>
					<Field label={t("home.config.name")}>
						{(id) => <TextField id={id} value={config.title ?? ""} placeholder={unnamed} onSave={(title): void => onChange({ title: title || undefined })} />}
					</Field>
				</div>
				{!widget && (
					<>
						<Field label={t("home.config.layout")}>
							{() => (
								<Select
									size="md"
									className="w-full"
									value={config.layout}
									disabled={type === "hero"}
									ariaLabel={t("home.config.layout")}
									options={layoutsFor(type).map((value) => ({ value, label: t(`home.layout.${value}`) }))}
									onChange={(layout): void => onChange({ layout })}
								/>
							)}
						</Field>
						<Field label={t("home.config.limit")}>
							{() => (
								<Select
									size="md"
									className="w-full"
									value={String(config.limit)}
									ariaLabel={t("home.config.limit")}
									options={amounts.map((value) => ({ value: String(value), label: String(value) }))}
									onChange={(limit): void => onChange({ limit: Number(limit) })}
								/>
							)}
						</Field>
					</>
				)}
			</div>

			<WidthPicks block={block} onPick={(width): void => onChange({ width })} />

			{type === "widget_note" && (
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
			)}

			{type !== "hero" && !widget && <CardStyles block={block} onPick={(card): void => onChange({ card })} />}

			{type !== "hero" && !widget && <EntrancePicks block={block} onPick={(entrance): void => onChange({ entrance })} />}

			{type === "source_latest" && (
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
			)}

			{type === "by_genre" && (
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
			)}

			{type === "because_you" && (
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
			)}

			{type === "custom_filter" && <Rule filter={config.filter ?? {}} builder={builder} total={total} onChange={onChange} />}

			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<button
					type="button"
					aria-pressed={!hidden}
					onClick={(): void => onChange({ hidden: !hidden })}
					className={cn(
						FOCUS_RING,
						"inline-flex h-8.5 items-center gap-2 rounded-full border border-border px-3.5 text-[13px] font-medium transition-colors hover:border-foreground/30 hover:bg-foreground/5",
						hidden && "text-muted-foreground",
					)}
				>
					<ShownIcon aria-hidden weight="bold" className="size-4" />
					{t(hidden ? "home.builder.hidden" : "home.builder.shown")}
				</button>
				<p className="text-[13px] text-muted-foreground">{t(`home.builder.saved.${mode}`)}</p>
			</div>
		</div>
	);
}
