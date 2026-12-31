import CategoryPopover from "./categories/CategoryPopover.tsx";
import { BooksIcon, EyeIcon, TrashIcon, type Icon } from "@phosphor-icons/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HeartButton from "./HeartButton.tsx";
import ShareButton from "./ShareButton.tsx";
import StatusPicks from "./StatusPicks.tsx";
import EditButton from "./EditButton.tsx";
import GoOnButton from "./GoOnButton.tsx";
import QueueButton from "./queue/QueueButton.tsx";
import StarScore from "./StarScore.tsx";
import GapsLink from "./GapsLink.tsx";
import { m } from "motion/react";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { CSSProperties, ReactNode } from "react";

type QuickEditProps = {
	item: LibraryItem;
	edits: LibraryEdits;
	/** On the cover itself, as wide as it is. Else a panel of its own. */
	onArt?: boolean;
	/** Said on top where the card itself does not: a spine, a small cover. */
	heading?: string;
	/** The list of categories it had open is gone. `from`: its button. */
	onListClosed?: (from: HTMLElement) => void;
	className?: string;
	style?: CSSProperties;
};

/** On a cover the six share its width, however narrow it is. */
const ART_BUTTON = "h-7.5 w-auto min-w-0 flex-1 shrink rounded-[10px] bg-transparent hover:bg-white/18";

/** What stands first when nothing is next. */
const LOOK = cn(
	FOCUS_RING,
	"inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full border border-border/70 text-[13.5px] font-semibold transition-colors hover:bg-foreground/6",
);

/** One of the small actions. */
const roundClass = (onArt: boolean, className?: string): string =>
	cn(
		FOCUS_RING,
		"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
		onArt ? cn("text-white", ART_BUTTON) : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
		className,
	);

type RoundProps = { icon: Icon; name: string; label: string; onArt: boolean; onClick: () => void; className?: string };

function Round({ icon: Glyph, name, label, onArt, onClick, className }: RoundProps): ReactNode {
	return (
		<button type="button" title={name} onClick={onClick} aria-label={label} className={roundClass(onArt, className)}>
			<Glyph aria-hidden weight="bold" className="size-4" />
		</button>
	);
}

/**
 * Quick edit (F167, D-82): go on with a series, the shelf it is on, its score, and the heart, the eye, its categories, the pencil,
 * *Share* and the bin. A drawer in the colours of the theme, or white on dark at the foot of a cover.
 *
 * @example
 * ```tsx
 * <QuickEdit item={item} edits={edits} />
 * ```
 */
export default function QuickEdit({ item, edits, onArt = false, heading, onListClosed, className, style }: QuickEditProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, score, seriesId, favorite, mode, categories } = item;
	const button = onArt ? ART_BUTTON : undefined;
	const lookLabel = t("library.look.label", { name: title });

	// Functions
	function look(): void {
		edits.look(seriesId);
	}

	function renderScore(): ReactNode {
		return <StarScore plain={!onArt} title={title} score={score} onChange={(next): void => edits.setScore(item, next)} className={onArt ? "flex-1" : "w-31"} />;
	}

	function renderActions(): ReactNode {
		return (
			<div className={cn("flex items-center", onArt && "justify-between")}>
				{onArt && renderHeart()}
				{(onArt || item.next) && <Round icon={EyeIcon} onArt={onArt} name={t("library.look.action")} label={lookLabel} onClick={look} />}
				<CategoryPopover
					mode={mode}
					edits={edits}
					items={[item]}
					onClosed={onListClosed}
					label={t("library.cat.label", { name: title })}
					className={roundClass(onArt, cn(categories.length > 0 && !onArt && "text-primary hover:text-primary"))}
				>
					<BooksIcon aria-hidden weight={categories.length > 0 ? "fill" : "bold"} className="size-4" />
				</CategoryPopover>
				<EditButton onArt={onArt} title={title} onClick={(): void => edits.open(seriesId)} className={button} />
				<ShareButton onArt={onArt} item={item} onClick={(): void => edits.share(seriesId)} className={button} />
				<Round
					icon={TrashIcon}
					onArt={onArt}
					name={t("library.remove.action")}
					onClick={(): void => edits.remove(item)}
					label={t("library.remove.label", { name: title })}
					className={onArt ? undefined : "hover:bg-destructive/12 hover:text-destructive"}
				/>
			</div>
		);
	}

	function renderHeart(): ReactNode {
		return (
			<HeartButton
				title={title}
				onArt={onArt}
				on={favorite !== null}
				onChange={(on): void => edits.setFavorite(item, on)}
				className={onArt ? button : "size-9 border border-border/70"}
			/>
		);
	}

	return (
		<m.div
			data-quick-edit
			style={style}
			animate={{ opacity: 1, y: 0 }}
			initial={{ opacity: 0, y: onArt ? 8 : -6 }}
			transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
			className={cn(
				"flex flex-col",
				onArt
					? "@container gap-1.5 rounded-b-(--lib-round) bg-linear-to-t from-black/97 from-70% to-transparent p-2 pt-12 text-white"
					: "gap-2.5 rounded-[20px] border border-foreground/14 bg-popover p-3 text-popover-foreground shadow-xl",
				className,
			)}
		>
			{heading && <p className="truncate px-1 text-[13.5px] leading-snug font-semibold">{heading}</p>}
			{(item.next || !onArt) && (
				<div className="flex items-center gap-2">
					{item.next ? (
						<GoOnButton keyed short={onArt} item={item} className={cn("h-9 flex-1 justify-center text-[13.5px]", onArt && "px-3 text-[13px]")} />
					) : (
						<button type="button" onClick={look} aria-label={lookLabel} className={LOOK}>
							<EyeIcon aria-hidden weight="bold" className="size-4" />
							{t("library.look.action")}
						</button>
					)}
					{!onArt && <QueueButton item={item} />}
					{!onArt && renderHeart()}
				</div>
			)}
			<GapsLink item={item} onArt={onArt} />
			<StatusPicks item={item} onArt={onArt} onChange={(status): void => edits.setStatus(item, status)} />
			{onArt ? (
				<>
					<div className="flex items-center gap-1">
						{renderScore()}
						<QueueButton item={item} className="hidden size-8 border-white/25 text-white hover:bg-white/18 @min-[11rem]:grid" />
					</div>
					{renderActions()}
				</>
			) : (
				<div className="flex items-center justify-between">
					{renderScore()}
					{renderActions()}
				</div>
			)}
		</m.div>
	);
}
