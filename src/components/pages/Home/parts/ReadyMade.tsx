import { READY_MADE, sectionKey, sectionKind, type SectionKind } from "../utils/catalog.ts";
import { exampleItems } from "../utils/examples.ts";
import { itemKey, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { CheckIcon, PlusIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import Cover from "./Cover.tsx";

import type { HomeBlock, HomeBuilder } from "@/api/Home/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ReadyMadeProps = {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	builder: HomeBuilder | undefined;
	/** Popular series, for the cards your library cannot fill yet. */
	pool: ReadonlyArray<SeriesCard>;
	/** The covers are still on their way. */
	loading: boolean;
	onAdd: (kind: SectionKind) => void;
	onRemove: (id: string) => void;
};

/** Covers on a card. */
const SAMPLES = 3;
const PLACES = Array.from({ length: SAMPLES }, (_, index) => index);

/** The five that came after the first section builder (RC-10). */
const NEW: ReadonlySet<SectionKind["type"]> = new Set(["tonight_30", "followed_week", "finale_soon", "ready_offline", "unread_volumes"]);

/**
 * *Ready-made sections*: six rules over your library, each with the covers it would show now and a button that puts it on this mode's Home
 * or takes it off. A card your library cannot fill yet shows popular series instead, and says *Example*.
 *
 * @example
 * ```tsx
 * <ReadyMade mode="anime" blocks={board.blocks} builder={builder} pool={pool} loading={false} onAdd={add} onRemove={board.remove} />
 * ```
 */
export default function ReadyMade({ mode, blocks, builder, pool, loading, onAdd, onRemove }: ReadyMadeProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;

	return (
		<section aria-labelledby="home-ready-made" className="flex flex-col gap-3.5">
			<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
				<h2 id="home-ready-made" className="font-heading text-[20px] font-bold">
					{t("home.ready")}
				</h2>
				<span aria-hidden className="font-heading text-[12px] tracking-[0.2em] text-muted-foreground">
					既製
				</span>
				<p className="text-[13px] text-pretty text-muted-foreground">{t("home.ready.say")}</p>
			</div>
			<ul className="m-0 grid list-none gap-3 p-0 @xl:grid-cols-2 @4xl:grid-cols-3">
				{READY_MADE.map((type) => {
					const kind = sectionKind(type);
					const name = t(sectionKey("block", type, mode));
					const own = (builder?.previews.find((preview) => preview.type === type)?.items ?? []).slice(0, SAMPLES);
					const example = own.length === 0;
					const samples = example ? exampleItems(type, pool, mode, SAMPLES) : own;
					const placed = blocks.find((block) => block.type === type);
					const Sign = placed ? CheckIcon : PlusIcon;
					return (
						<li key={type} className="relative isolate flex flex-col overflow-hidden rounded-[24px] border border-border/80 bg-card/85 p-4.5">
							<span
								aria-hidden
								className="pointer-events-none absolute -right-2 -bottom-7 -z-10 font-heading text-[92px] leading-none font-bold whitespace-nowrap text-foreground/[0.05] select-none"
							>
								{kind.mark.slice(0, 2)}
							</span>
							<div className="flex items-start gap-3">
								<div className="min-w-0 flex-1">
									<h3 className="font-heading text-[17px] leading-tight font-bold">{name}</h3>
									<p className="mt-1.5 text-[13px] leading-snug text-pretty text-muted-foreground">{t(sectionKey("say", type, mode))}</p>
								</div>
								{NEW.has(type) && (
									<span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.08em] uppercase ring-1 ring-primary/30">
										{t("home.ready.new")}
									</span>
								)}
							</div>
							<div className="mt-3.5 flex flex-1 items-end">
								{samples.length > 0 ? (
									<ul className="m-0 grid w-full list-none grid-cols-3 gap-2 p-0">
										{samples.map((item) => (
											<li key={itemKey(item)} className="min-w-0">
												<Cover item={item} className="aspect-8/5 rounded-[12px] ring-1 ring-foreground/10" />
												<span
													className="mt-1.5 block truncate text-[11.5px] text-muted-foreground tabular-nums"
													title={[item.title, noteText(item.note, mode, words)].filter(Boolean).join(" · ")}
												>
													{noteText(item.note, mode, words) ?? item.title}
												</span>
											</li>
										))}
									</ul>
								) : loading ? (
									<span aria-hidden className="grid w-full grid-cols-3 gap-2">
										{PLACES.map((place) => (
											<span key={place} className="mb-[1.55rem] block aspect-8/5 rounded-[12px] bg-foreground/8" />
										))}
									</span>
								) : (
									<p className="w-full rounded-[14px] border border-dashed border-border px-3 py-6 text-center text-[12.5px] text-pretty text-muted-foreground">
										{t("home.ready.empty")}
									</p>
								)}
							</div>
							<div className="mt-3.5 flex items-center gap-3">
								<button
									type="button"
									aria-pressed={placed !== undefined}
									aria-label={`${name}: ${t(`home.ready.${placed ? "on" : "add"}.${mode}`)}`}
									onClick={(): void => (placed ? onRemove(placed.id) : onAdd(kind))}
									className={cn(
										FOCUS_RING,
										"inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition-colors",
										placed ? "bg-card text-foreground ring-1 ring-primary/50 hover:bg-foreground/5" : "bg-foreground text-background hover:bg-foreground/88",
									)}
								>
									<Sign aria-hidden weight="bold" className={cn("size-3.5", placed && "text-primary")} />
									{t(`home.ready.${placed ? "on" : "add"}.${mode}`)}
								</button>
								{example && samples.length > 0 && <span className="text-[12px] text-muted-foreground">{t("home.ready.example")}</span>}
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
