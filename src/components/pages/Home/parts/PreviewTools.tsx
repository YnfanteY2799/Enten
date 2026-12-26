import { isWidget, layoutsFor, LIMIT } from "../utils/catalog.ts";
import { widthOf, widthsFor } from "../utils/width.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import {
	ArrowsInLineHorizontalIcon,
	ArrowsOutLineHorizontalIcon,
	CalendarDotsIcon,
	CardsThreeIcon,
	ClockIcon,
	EyeIcon,
	EyeSlashIcon,
	GridFourIcon,
	GridNineIcon,
	LayoutIcon,
	ListIcon,
	MinusIcon,
	PlusIcon,
	RankingIcon,
	SlideshowIcon,
	TextColumnsIcon,
	TrashIcon,
	type Icon,
} from "@phosphor-icons/react";

import type { HomeBlock, HomeBlockConfig, HomeLayout } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type PreviewToolsProps = {
	block: HomeBlock;
	name: string;
	onChange: (config: Partial<HomeBlockConfig>) => void;
	onRemove: () => void;
};

const LAYOUT_ICONS: Record<Exclude<HomeLayout, "widget">, Icon> = {
	hero: SlideshowIcon,
	carousel: SlideshowIcon,
	grid: GridFourIcon,
	list: ListIcon,
	feature: LayoutIcon,
	compact: TextColumnsIcon,
	timeline: ClockIcon,
	ranked: RankingIcon,
	week: CalendarDotsIcon,
	deck: CardsThreeIcon,
	mosaic: GridNineIcon,
};

const TOOL = cn(
	FOCUS_RING,
	"grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
);

function Rule(): ReactNode {
	return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

/**
 * The lit section's tools, at the foot of the live preview: its layout, a step wider or narrower, one item more or less, hide and remove. The same settings as in the
 * form above, within reach of what they change.
 *
 * @example
 * ```tsx
 * <PreviewTools block={block} name="Continue watching" onChange={change} onRemove={remove} />
 * ```
 */
export default function PreviewTools({ block, name, onChange, onRemove }: PreviewToolsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { layout, limit, hidden = false } = block.config;
	const hide = t(hidden ? "home.edit.show" : "home.edit.hide", { name });
	const remove = t("home.edit.remove", { name });

	const widget = isWidget(block.type);
	const widths = widthsFor(block.type);
	const at = widths.indexOf(widthOf(block));

	const step = (key: string, StepIcon: Icon, config: Partial<HomeBlockConfig> | null): ReactNode => (
		<button
			type="button"
			title={t(key)}
			aria-label={t(key)}
			disabled={config === null}
			onClick={(): void => {
				if (config) onChange(config);
			}}
			className={TOOL}
		>
			<StepIcon aria-hidden weight="bold" className="size-3.5" />
		</button>
	);

	return (
		<div
			role="toolbar"
			aria-label={name}
			className="flex max-w-full scrollbar-none items-center overflow-x-auto rounded-full border border-border bg-card p-1 shadow-[0_14px_34px_-16px_rgb(0_0_0/0.7)] select-none"
		>
			{layout !== "hero" && !widget && (
				<>
					{layoutsFor(block.type).map((value) => {
						if (value === "widget") return null;
						const LayoutIcon = LAYOUT_ICONS[value];
						const label = t(`home.layout.${value}`);
						return (
							<button
								key={value}
								type="button"
								title={label}
								aria-label={label}
								aria-pressed={value === layout}
								onClick={(): void => onChange({ layout: value })}
								className={cn(TOOL, value === layout && "bg-primary/14 text-primary hover:bg-primary/14 hover:text-primary")}
							>
								<LayoutIcon aria-hidden weight="bold" className="size-4" />
							</button>
						);
					})}
					<Rule />
				</>
			)}
			{step("home.preview.narrower", ArrowsInLineHorizontalIcon, widths[at + 1] ? { width: widths[at + 1] } : null)}
			<span role="status" className="min-w-16 text-center text-[12.5px] font-semibold whitespace-nowrap text-foreground">
				{t(`home.width.${widthOf(block)}`)}
			</span>
			{step("home.preview.wider", ArrowsOutLineHorizontalIcon, widths[at - 1] ? { width: widths[at - 1] } : null)}
			<Rule />
			{!widget && (
				<>
					{step("home.preview.fewer", MinusIcon, limit > LIMIT.min ? { limit: limit - 1 } : null)}
					<span role="status" className="min-w-14 text-center text-[12.5px] font-semibold whitespace-nowrap text-foreground tabular-nums">
						{t("home.items", { count: limit })}
					</span>
					{step("home.preview.more", PlusIcon, limit < LIMIT.max ? { limit: limit + 1 } : null)}
					<Rule />
				</>
			)}
			<button type="button" title={hide} aria-label={hide} onClick={(): void => onChange({ hidden: !hidden })} className={TOOL}>
				{hidden ? <EyeSlashIcon aria-hidden weight="bold" className="size-4" /> : <EyeIcon aria-hidden weight="bold" className="size-4" />}
			</button>
			<button type="button" title={remove} aria-label={remove} onClick={onRemove} className={TOOL}>
				<TrashIcon aria-hidden weight="bold" className="size-4" />
			</button>
		</div>
	);
}
