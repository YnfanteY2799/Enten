import { memo, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { NovelBlock, NovelSpan } from "@/api/Reader/index.ts";
import type { NovelPress } from "../utils/view.ts";

type TextProps = Pick<NovelPress, "onLink" | "onNote"> & { address: string };

type NovelTextProps = NovelPress & {
	address: string;
	part: number;
	blocks: ReadonlyArray<NovelBlock> | "broken";
	/** Of this file of the book: "3 17". */
	marked: string;
	/** Between two paragraphs, in the size of the letters. */
	gap: number;
	/** The highest a picture gets, in points. */
	tall: number;
};

const LINK =
	"rounded-sm underline decoration-current/45 underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-current";
/** How a heading of each step looks. */
const HEADS = ["text-[1.6em] mb-[0.9em]", "text-[1.6em] mb-[0.9em]", "text-[1.3em] mb-[0.8em]", "text-[1.12em] mb-[0.7em]"];

/** How one piece looks. Empty for plain text. */
function lookOf({ text, italic, bold, caps, dots, strike, sup, sub, note }: NovelSpan): string {
	/** The number of a note stands above the line, also where the book leaves that to its own style. */
	const raised = sup || (note !== undefined && text.trim().length <= 5);
	return cn(
		italic && "italic",
		bold && "font-bold",
		caps && "[font-variant-caps:small-caps]",
		dots && "[text-emphasis:filled_dot] [text-emphasis-position:over_right]",
		strike && "line-through",
		(raised || sub) && "text-[0.72em] leading-none",
		raised && "align-super",
		sub && "align-sub",
	);
}

/** One piece of a paragraph. */
function Piece({ span, address, onLink, onNote }: TextProps & { span: NovelSpan }): ReactNode {
	// Constants
	const { text, ruby, to, note, picture } = span;
	const className = lookOf(span);

	// Functions
	function go(event: MouseEvent<HTMLElement>): void {
		event.preventDefault();
		if (note) onNote(note, event.currentTarget);
		else if (to) onLink(to);
	}

	// Constants
	const said = ruby ? (
		<ruby>
			{text}
			<rt className="text-[0.5em] select-none">{ruby}</rt>
		</ruby>
	) : (
		text
	);
	const drawn = picture === undefined ? said : <img alt={text} src={`${address}${String(picture)}`} className="inline h-[1.1em] w-auto align-[-0.15em]" />;

	if (note || to) {
		return (
			// The address stays what it is: a link of the book is none of the app.
			<a
				href={window.location.hash}
				onClick={go}
				data-novel-note={note ? "" : undefined}
				data-novel-link={note ? undefined : ""}
				className={cn(LINK, className)}
			>
				{drawn}
			</a>
		);
	}
	return className ? <span className={className}>{drawn}</span> : drawn;
}

/** The pieces of a paragraph, one after another. */
export function Pieces({ spans, ...press }: TextProps & { spans: ReadonlyArray<NovelSpan> }): ReactNode {
	return spans.map((span, at) => <Piece key={String(at)} span={span} {...press} />);
}

type PictureBlockProps = Pick<NovelTextProps, "address" | "tall" | "onPicture"> & { block: Extract<NovelBlock, { kind: "picture" }>; below: CSSProperties };

/** A picture between two paragraphs. It opens large. */
function PictureBlock({ block, address, tall, below, onPicture }: PictureBlockProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { width, height, alt, picture } = block;

	return (
		<div className="flex justify-center py-[0.4em]" style={below}>
			<button
				type="button"
				data-novel-picture
				onClick={(): void => onPicture(block)}
				aria-label={t("reader.novel.picture", { name: alt || "" })}
				className="max-w-full cursor-zoom-in break-inside-avoid rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-current"
			>
				<img
					alt=""
					draggable={false}
					src={`${address}${String(picture)}`}
					width={width ?? undefined}
					height={height ?? undefined}
					// How large it gets is known before it is here, so nothing jumps.
					style={
						width && height ? { width: Math.min(width, (tall * width) / height), aspectRatio: `${String(width)} / ${String(height)}` } : { maxHeight: tall }
					}
					className="block h-auto max-w-full"
				/>
			</button>
		</div>
	);
}

type BlockProps = Omit<NovelTextProps, "blocks" | "part" | "marked"> & { block: NovelBlock };

function Block({ block, address, gap, tall, onLink, onNote, onPicture }: BlockProps): ReactNode {
	// Constants
	const press = { address, onLink, onNote };
	const below: CSSProperties = { marginBottom: `${String(gap)}em` };

	switch (block.kind) {
		case "head": {
			const Tag = block.level <= 1 ? "h2" : block.level === 2 ? "h3" : "h4";
			return (
				<Tag className={cn("mt-0 break-after-avoid pt-[1.6em] font-heading leading-snug font-bold text-balance", HEADS[Math.min(block.level, 3)])}>
					<Pieces spans={block.spans} {...press} />
				</Tag>
			);
		}
		case "text":
			return (
				<p
					className={cn("mt-0 whitespace-pre-line", block.align === "center" && "text-center", block.align === "right" && "text-right")}
					style={{ ...below, paddingInlineStart: `${String(block.indent * 1.5)}em`, textIndent: block.align || block.flush ? undefined : "1.4em" }}
				>
					<Pieces spans={block.spans} {...press} />
				</p>
			);
		case "item":
			return (
				<p
					className="relative mt-0 whitespace-pre-line"
					style={{ marginBottom: `${String(gap / 2)}em`, paddingInlineStart: `${String((block.depth + 1) * 1.6)}em` }}
				>
					{block.mark !== null && (
						<span className="absolute text-end" style={{ insetInlineStart: `${String(block.depth * 1.6 - 1)}em`, width: "2.2em" }}>
							{block.mark}
						</span>
					)}
					<Pieces spans={block.spans} {...press} />
				</p>
			);
		case "table":
			return (
				<div className="overflow-x-auto" style={below}>
					<table className="mx-auto border-collapse text-[0.92em] leading-normal">
						<tbody>
							{block.rows.map((row, at) => (
								<tr key={String(at)}>
									{row.map(({ head, spans }, cell) => {
										const Cell = head ? "th" : "td";
										return (
											<Cell key={String(cell)} className="border border-current/25 px-3 py-1.5 text-start align-top">
												<Pieces spans={spans} {...press} />
											</Cell>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			);
		case "picture":
			return <PictureBlock block={block} address={address} below={below} tall={tall} onPicture={onPicture} />;
		case "break":
			return (
				<div className="text-center tracking-[0.3em] opacity-70" style={{ paddingBlock: `${String(gap)}em`, minHeight: "1em", ...below }}>
					{block.mark}
				</div>
			);
		// It opens beside its number.
		case "note":
			return null;
	}
}

/**
 * One file of a novel. Every block is an element of its own, in the order of the file: that is how a place is found again.
 *
 * @example
 * ```tsx
 * <NovelText part={3} blocks={blocks} marked="" gap={1.1} tall={700} address={address} onLink={go} onNote={open} onPicture={enlarge} />
 * ```
 */
const NovelText = memo(function NovelText({ part, blocks, marked, ...rest }: NovelTextProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const marks = new Set(marked.split(" "));

	if (blocks === "broken") {
		return (
			<div>
				<p role="alert" className="mt-0 mb-[1.5em] text-center opacity-75">
					{t("reader.novel.broken")}
				</p>
			</div>
		);
	}
	return blocks.map((block, at) => (
		<div
			key={`${String(part)}.${String(at)}`}
			data-block={at}
			className={cn(
				marks.has(String(at)) && "relative before:absolute before:-start-5 before:h-[1.1em] before:w-1 before:rounded-full before:bg-primary",
				// There is room above the words of a heading.
				marks.has(String(at)) && (block.kind === "head" ? "before:bottom-[1.6em]" : "before:top-[0.35em]"),
			)}
		>
			<Block block={block} {...rest} />
		</div>
	));
});

export default NovelText;
