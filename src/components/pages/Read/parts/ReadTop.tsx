import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ArrowLeftIcon, ColumnsIcon, MinusIcon, PlusIcon, RectangleIcon } from "@phosphor-icons/react";

import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ReaderMode } from "@/api/Reader/index.ts";
import type { ReactNode } from "react";

type ReadTopProps = {
	title: string;
	subtitle: string;
	/** Nothing is open, so there is nothing to set. */
	bare: boolean;
	mode: ReaderMode;
	spreads: ReaderPrefs["spreads"];
	stripWidth: number;
	/** `null`: a book without a series has no heart. */
	favorite: boolean | null;
	/** How far the download is that is read. */
	chip?: ReactNode;
	onMode: (mode: ReaderMode) => void;
	onSpreads: (spreads: ReaderPrefs["spreads"]) => void;
	onWider: (yes: boolean) => void;
	onFavorite: (on: boolean) => void;
	onBack: () => void;
};

/**
 * The top of the reader, as in RC-19: back, what is read, *Paged* or *Webtoon*, and under it how many pages stand side by side, or how wide the
 * strip is.
 *
 * @example
 * ```tsx
 * <ReadTop title="Berserk" subtitle="Chapter 12 · 21 pages" bare={false} mode="paged" spreads="auto" stripWidth={60} favorite={false} onMode={setMode} onSpreads={setSpreads} onWider={widen} onFavorite={setFavorite} onBack={leave} />
 * ```
 */
export default function ReadTop(props: ReadTopProps): ReactNode {
	// Props
	const { title, subtitle, bare, mode, spreads, stripWidth, favorite, chip, onMode, onSpreads, onWider, onFavorite, onBack } = props;

	// Hooks
	const t = useT();

	return (
		<>
			<header className="flex h-16 items-center gap-3 border-b border-white/10 bg-neutral-950 px-5 max-sm:px-2">
				<RoundButton icon={ArrowLeftIcon} label={t("reader.back")} onClick={onBack} />
				<div className="min-w-0 flex-1">
					<h1 title={title} className="truncate font-heading text-[17px] leading-tight font-bold">
						{title}
					</h1>
					<p className="m-0 truncate text-[12.5px] text-white/70 tabular-nums">{subtitle}</p>
				</div>
				{!bare && chip}
				{!bare && (
					<Segmented
						size="sm"
						value={mode}
						onValueChange={onMode}
						aria-label={t("reader.mode")}
						options={(["paged", "webtoon"] as const).map((value) => ({ value, label: t(`reader.mode.${value}`) }))}
					/>
				)}
			</header>
			<div className={cn("pointer-events-none flex justify-center", bare && "hidden")}>
				<div className="pointer-events-auto flex h-13 items-center gap-2 rounded-full border border-white/12 bg-neutral-900 ps-4 pe-2 shadow-lg shadow-black/40">
					{mode === "paged" ? (
						<>
							<span className="text-[13px] font-medium max-sm:hidden">{t("reader.spreads")}</span>
							<Segmented
								size="xs"
								value={spreads}
								onValueChange={onSpreads}
								aria-label={t("reader.spreads.label")}
								options={[
									{ value: "auto", label: t("reader.spreads.auto") },
									{ value: "single", label: <RectangleIcon aria-label={t("reader.spreads.single")} className="size-4 rotate-90" /> },
									{ value: "double", label: <ColumnsIcon aria-label={t("reader.spreads.double")} className="size-4" /> },
								]}
							/>
						</>
					) : (
						<>
							<span className="text-[13px] font-medium max-sm:hidden">{t("reader.width")}</span>
							<RoundButton
								icon={MinusIcon}
								label={t("reader.width.less")}
								disabled={stripWidth <= 40}
								onClick={(): void => onWider(false)}
								className="size-8"
							/>
							<span className="w-10 text-center font-mono text-[13px] tabular-nums">{stripWidth}%</span>
							<RoundButton icon={PlusIcon} label={t("reader.width.more")} disabled={stripWidth >= 100} onClick={(): void => onWider(true)} className="size-8" />
						</>
					)}
					{favorite !== null && <HeartButton onArt title={title} on={favorite} onChange={onFavorite} className="size-9 bg-transparent hover:bg-white/15" />}
				</div>
			</div>
		</>
	);
}
