import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import { ArrowLeftIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import RoundButton, { RING } from "./RoundButton.tsx";
import ArrivingChip from "./ArrivingChip.tsx";

import type { Arriving } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type WatchTopProps = {
	title: string;
	subtitle: string | null;
	cover: string | null;
	/** `null`: a video outside the Library has no heart. */
	favorite: boolean | null;
	onFavorite: (on: boolean) => void;
	onSafety: () => void;
	/** `null`: all of it is here. */
	arriving: Arriving | null;
	onArriving: () => void;
	onBack: () => void;
};

/**
 * The top of the Watch page: back, what plays, that it was checked, and the heart.
 *
 * @example
 * ```tsx
 * <WatchTop title="Frieren" subtitle="Episode 5" cover={cover} favorite={false} arriving={null} onArriving={openInfo} onFavorite={setFavorite} onSafety={openSafety} onBack={back} />
 * ```
 */
export default function WatchTop(props: WatchTopProps): ReactNode {
	// Props
	const { title, subtitle, cover, favorite, arriving, onArriving, onFavorite, onSafety, onBack } = props;

	// Hooks
	const t = useT();

	return (
		<div className="flex items-center gap-3 px-5 py-4">
			<RoundButton icon={ArrowLeftIcon} label={t("watch.back")} onClick={onBack} className="bg-black/50 hover:bg-black/75" />
			{cover && <img alt="" src={cover} draggable={false} referrerPolicy="no-referrer" className="h-10 w-7 shrink-0 rounded object-cover max-sm:hidden" />}
			<div className="min-w-0 flex-1 [text-shadow:0_1px_4px_rgb(0_0_0/.8)]">
				<h1 className="truncate text-[15px] font-semibold">{title}</h1>
				{subtitle && <p className="m-0 truncate text-[13px] text-white/85">{subtitle}</p>}
			</div>
			{arriving && <ArrivingChip arriving={arriving} onClick={onArriving} />}
			<button
				type="button"
				onClick={onSafety}
				className={`${RING} inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-950/85 px-3 text-[12.5px] font-semibold text-emerald-100 hover:bg-emerald-900`}
			>
				<ShieldCheckIcon aria-hidden weight="fill" className="size-4" />
				{t("watch.checked")}
			</button>
			{favorite !== null && <HeartButton onArt title={title} on={favorite} onChange={onFavorite} className="size-10" />}
		</div>
	);
}
