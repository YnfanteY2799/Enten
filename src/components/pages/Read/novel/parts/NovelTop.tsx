import { ArrowLeftIcon, BookmarkSimpleIcon, CornersInIcon, CornersOutIcon } from "@phosphor-icons/react";
import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { NovelPrefs } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

type NovelTopProps = {
	title: string;
	/** Which volume, and which chapter of it. */
	subtitle: string;
	prefs: NovelPrefs;
	/** `null`: a book without a series has no heart. */
	favorite: boolean | null;
	/** There is a bookmark on the screen. `null`: this book cannot have any. */
	marked: boolean | null;
	fullscreen: boolean;
	onPrefs: (change: Partial<NovelPrefs>) => void;
	onFavorite: (on: boolean) => void;
	onMark: () => void;
	onFullscreen: () => void;
	onBack: () => void;
};

/**
 * The top of the reader for a novel, as in RC-19: back, what is read, the size of the text, its colours, the bookmark and the heart.
 *
 * @example
 * ```tsx
 * <NovelTop title="The Apothecary Diaries" subtitle="Volume 3 · Chapter 4" prefs={novel} favorite={false} marked={false} fullscreen={false} onPrefs={change} onFavorite={setFavorite} onMark={mark} onFullscreen={toggleFull} onBack={leave} />
 * ```
 */
export default function NovelTop(props: NovelTopProps): ReactNode {
	// Props
	const { title, subtitle, prefs, favorite, marked, fullscreen, onPrefs, onFavorite, onMark, onFullscreen, onBack } = props;

	// Hooks
	const t = useT();

	return (
		<header className="flex h-16 items-center gap-2 border-b border-white/10 bg-neutral-950 px-5 max-sm:px-2">
			<RoundButton icon={ArrowLeftIcon} label={t("reader.back")} onClick={onBack} />
			<div className="min-w-0 flex-1 ps-1">
				<h1 title={title} className="truncate font-heading text-[17px] leading-tight font-bold">
					{title}
				</h1>
				<p data-novel-where title={subtitle} className="m-0 truncate text-[12.5px] text-white/75">
					{subtitle}
				</p>
			</div>
			<div className="flex items-center gap-3 pe-2 max-lg:hidden">
				<Segmented
					size="xs"
					value={prefs.size}
					onValueChange={(size): void => onPrefs({ size })}
					aria-label={t("reader.novel.size")}
					options={(["s", "m", "l"] as const).map((value) => ({ value, label: <span title={t(`reader.novel.size.${value}`)}>{value.toUpperCase()}</span> }))}
				/>
				<Segmented
					size="xs"
					value={prefs.theme}
					onValueChange={(theme): void => onPrefs({ theme })}
					aria-label={t("reader.novel.theme")}
					options={(["paper", "sepia", "night"] as const).map((value) => ({ value, label: t(`reader.novel.theme.${value}`) }))}
				/>
			</div>
			{marked !== null && (
				<RoundButton
					onClick={onMark}
					pressed={marked}
					icon={BookmarkSimpleIcon}
					weight={marked ? "fill" : "regular"}
					label={t(marked ? "reader.novel.unmark" : "reader.novel.mark")}
				/>
			)}
			{favorite !== null && <HeartButton onArt title={title} on={favorite} onChange={onFavorite} className="size-10 bg-transparent hover:bg-white/15" />}
			<RoundButton onClick={onFullscreen} icon={fullscreen ? CornersInIcon : CornersOutIcon} label={t(fullscreen ? "watch.window" : "watch.fullscreen")} />
		</header>
	);
}
