import { GROUPS, sectionKey, SECTIONS, type SectionGroup, type SectionKind } from "../utils/catalog.ts";
import { itemKey, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CheckIcon, LockSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import LayoutSketch from "./LayoutSketch.tsx";
import Cover from "./Cover.tsx";

import type { HomeBlock, HomeBuilder } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SectionGalleryProps = {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	builder: HomeBuilder | undefined;
	onAdd: (kind: SectionKind) => void;
	onRemove: (id: string) => void;
};

type GalleryCardProps = Pick<SectionGalleryProps, "mode" | "builder" | "onAdd" | "onRemove"> & {
	kind: SectionKind;
	/** The ones of this kind on Home now. */
	on: ReadonlyArray<HomeBlock>;
};

/** Covers on a card. */
const SAMPLES = 3;

function GalleryCard({ mode, kind, on, builder, onAdd, onRemove }: GalleryCardProps): ReactNode {
	// Props
	const { type, icon: KindIcon, mark, many } = kind;

	// Hooks
	const words = useIntl();
	const { t } = words;

	// Constants
	const locked = kind.group === "trackers";
	const active = on.length > 0;
	const first = on[0];
	const samples = (builder?.previews.find((preview) => preview.type === type)?.items ?? []).slice(0, SAMPLES);
	const state = locked
		? t("home.gallery.needsSync")
		: !active
			? t("home.gallery.add")
			: many
				? t("home.gallery.another", { count: on.length })
				: t("home.gallery.on");
	const Sign = locked ? LockSimpleIcon : active && !many ? CheckIcon : PlusIcon;

	return (
		<button
			type="button"
			disabled={locked}
			aria-pressed={many || locked ? undefined : active}
			onClick={(): void => {
				if (first && !many) onRemove(first.id);
				else onAdd(kind);
			}}
			className={cn(
				FOCUS_RING,
				"group/pick relative isolate flex h-full w-full flex-col overflow-hidden rounded-[24px] border p-4 text-left transition-colors",
				active ? "border-primary/60 bg-primary/8" : "border-border/70 bg-card/60",
				locked ? "opacity-60" : "hover:border-primary/50 hover:bg-card",
			)}
		>
			<span
				aria-hidden
				className="pointer-events-none absolute -right-2 -bottom-5 -z-10 font-heading text-[84px] leading-none font-bold whitespace-nowrap text-foreground/[0.045] select-none"
			>
				{mark}
			</span>
			<span className="flex items-start justify-between gap-3">
				<span className="flex min-w-0 items-center gap-2.5 font-heading text-[16.5px] leading-snug font-semibold text-foreground">
					<KindIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
					{t(sectionKey("block", type, mode))}
				</span>
				<span
					aria-hidden
					className={cn(
						"grid size-7 shrink-0 place-items-center rounded-full border transition-colors",
						active && !many
							? "border-primary bg-primary text-primary-foreground"
							: "border-border text-muted-foreground group-hover/pick:border-primary/60 group-hover/pick:text-foreground",
					)}
				>
					<Sign weight="bold" className="size-3.5" />
				</span>
			</span>
			<span className="mt-1.5 block text-[13px] leading-snug text-pretty text-muted-foreground">{t(sectionKey("say", type, mode))}</span>
			<span className="mt-4 mb-3.5 block flex-1">
				{samples.length > 0 ? (
					<span className="grid grid-cols-3 gap-2.5">
						{samples.map((item) => (
							<span key={itemKey(item)} className="min-w-0">
								<Cover item={item} className="aspect-4/3 rounded-[12px] ring-1 ring-foreground/10" />
								<span className="mt-1 block truncate text-[11.5px] text-muted-foreground tabular-nums">{noteText(item.note, mode, words) ?? item.title}</span>
							</span>
						))}
					</span>
				) : (
					<LayoutSketch type={type} />
				)}
			</span>
			<span className={cn("text-[12.5px] font-semibold", active ? "text-primary" : "text-foreground/80")}>{state}</span>
		</button>
	);
}

/**
 * Every section Enten has, to pick from: press one to put it on this Home, press it again to take it off. The covers are your own, from
 * its real rule; until the library has some, a sketch shows its shape. Kinds with a choice of their own (a genre, a source) add another one
 * each time.
 *
 * @example
 * ```tsx
 * <SectionGallery mode="anime" blocks={board.blocks} builder={builder} onAdd={add} onRemove={board.remove} />
 * ```
 */
export default function SectionGallery({ mode, blocks, builder, onAdd, onRemove }: SectionGalleryProps): ReactNode {
	// Hooks
	const { t } = useIntl();

	const group = (id: SectionGroup): ReactNode => (
		<section key={id} aria-labelledby={`gallery-${id}`} className="flex flex-col gap-3.5">
			<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
				<h3 id={`gallery-${id}`} className="font-heading text-[18px] font-semibold">
					{t(`home.group.${id}`)}
				</h3>
				<p className="text-[13px] text-muted-foreground">{t(`home.group.${id}.say`)}</p>
			</div>
			<ul className="m-0 grid list-none gap-3 p-0 @xl:grid-cols-2 @4xl:grid-cols-3 @[90rem]:grid-cols-4">
				{SECTIONS.filter((kind) => kind.group === id).map((kind) => (
					<li key={kind.type}>
						<GalleryCard mode={mode} kind={kind} builder={builder} onAdd={onAdd} onRemove={onRemove} on={blocks.filter((block) => block.type === kind.type)} />
					</li>
				))}
			</ul>
		</section>
	);

	return <div className="flex flex-col gap-9">{GROUPS.map(group)}</div>;
}
