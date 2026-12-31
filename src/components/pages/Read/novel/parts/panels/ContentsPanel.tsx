import { BookOpenIcon, BookmarkSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import RoundButton, { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { PanelTitle } from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { chapterAt } from "../../utils/places.ts";

import type { NovelBook, NovelMark, NovelSpot } from "@/api/Reader/index.ts";

type ContentsPanelProps = {
	book: NovelBook;
	/** Which chapter is read. -1: none yet. */
	now: number;
	/** `null`: this book cannot have any. */
	marks: ReadonlyArray<NovelMark> | null;
	onOpen: (spot: NovelSpot) => void;
	onUnmark: (mark: NovelMark) => void;
};

const ROW = `${RING} flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/10`;

/**
 * *Contents*: the bookmarks of the volume, then the chapters of the book. The one that is read is in view when the panel opens.
 *
 * @example
 * ```tsx
 * <ContentsPanel book={session.text} now={3} marks={marks} onOpen={goTo} onUnmark={remove} />
 * ```
 */
export default function ContentsPanel({ book, now, marks, onOpen, onUnmark }: ContentsPanelProps): ReactNode {
	// Refs
	const nowRef = useRef<HTMLLIElement>(null);

	// Hooks
	const t = useT();

	// Constants
	const { contents, letters } = book;

	// Effects
	useEffect(() => {
		nowRef.current?.scrollIntoView({ block: "center" });
	}, []);

	return (
		<>
			{marks !== null && (
				<section className="mb-5">
					<PanelTitle>{t("reader.novel.marks")}</PanelTitle>
					{marks.length === 0 ? (
						<p className="m-0 text-[13px] text-pretty text-white/75">{t("reader.novel.marks.none")}</p>
					) : (
						<ul data-novel-marks className="m-0 flex list-none flex-col gap-0.5 p-0">
							{marks.map((mark) => {
								const chapter = contents[chapterAt(contents, mark)];
								return (
									<li key={mark.id} className="flex items-center gap-1">
										<button type="button" onClick={(): void => onOpen(mark)} className={ROW}>
											<BookmarkSimpleIcon aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0 text-primary" />
											<span className="min-w-0 flex-1">
												<span className="line-clamp-2 font-medium wrap-anywhere">{mark.words || t("reader.novel.marks.picture")}</span>
												{chapter && chapter.title !== mark.words && <span className="block truncate text-[12.5px] text-white/75">{chapter.title}</span>}
											</span>
										</button>
										<RoundButton
											icon={TrashIcon}
											label={t("reader.novel.unmark.one", { words: mark.words })}
											onClick={(): void => onUnmark(mark)}
											className="size-9"
										/>
									</li>
								);
							})}
						</ul>
					)}
				</section>
			)}
			<PanelTitle>{t("reader.novel.chapters")}</PanelTitle>
			{contents.length === 0 ? (
				<p className="m-0 text-[13px] text-pretty text-white/75">{t("reader.novel.chapters.none")}</p>
			) : (
				<ol data-novel-contents className="m-0 flex list-none flex-col gap-0.5 p-0">
					{contents.map((chapter, at) => (
						<li key={String(at)} ref={at === now ? nowRef : undefined} style={{ paddingInlineStart: Math.min(chapter.depth, 4) * 16 }}>
							<button
								type="button"
								onClick={(): void => onOpen(chapter)}
								aria-current={at === now ? "true" : undefined}
								className={cn(ROW, "w-full", at === now && "bg-white/12")}
							>
								{at === now && <BookOpenIcon aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0" />}
								<span className={cn("min-w-0 flex-1 wrap-anywhere", chapter.depth === 0 && "font-medium")}>{chapter.title}</span>
								<span className="shrink-0 pt-px text-[12.5px] text-white/75 tabular-nums">
									{Math.min(100, Math.floor((chapter.from / Math.max(1, letters)) * 100))}%
								</span>
							</button>
						</li>
					))}
				</ol>
			)}
		</>
	);
}
