import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { isWidget, layoutsFor, LIMIT, sectionKey, sectionKind } from "../utils/catalog.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import type { ReactNode } from "react";
import Select from "@/components/ui/Select.tsx";
import EntrancePicks from "./EntrancePicks.tsx";
import WidthPicks from "./WidthPicks.tsx";
import CardStyles from "./CardStyles.tsx";
import { Field, TextField } from "./SectionFields.tsx";
import SectionAsks from "./SectionAsks.tsx";

import type { HomeBlock, HomeBlockConfig, HomeBuilder } from "@/api/Home/index.ts";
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

			{type !== "hero" && !widget && <CardStyles block={block} onPick={(card): void => onChange({ card })} />}

			{type !== "hero" && !widget && <EntrancePicks block={block} onPick={(entrance): void => onChange({ entrance })} />}

			<SectionAsks block={block} total={total} sources={sources} builder={builder} onChange={onChange} />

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
