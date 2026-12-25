import { CheckIcon, FolderOpenIcon, HardDriveIcon } from "@phosphor-icons/react";
import { revealDownload } from "@/components/pages/Downloads/utils/revealFiles.ts";
import { qualityTags, type GetPhase } from "@/components/pages/Search/utils/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { OnDisk } from "../utils/useOnDisk.ts";
import type { ReactNode } from "react";

export type ReleaseGet = { phase: GetPhase; error: string | null; note: string | null; onGet: () => void };

const GET_LABEL: Record<GetPhase, string> = {
	idle: "search.row.get",
	confirm: "search.row.get",
	loading: "search.row.getting",
	queued: "search.row.queued",
	error: "search.row.retry",
};

const PILL = cn(FOCUS_RING, "relative inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap tabular-nums transition-colors");

/** `small` is for a line of the compact layout. */
type Sized = { small?: boolean };

/** *Get*, and how it is going. */
export function GetAction({ item, get, small = false }: { item: HomeBlockItem; get: ReleaseGet } & Sized): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { phase, onGet } = get;
	const linked = Boolean(item.release?.magnet || item.release?.torrentUrl);

	return (
		<Button
			size="sm"
			type="button"
			onClick={onGet}
			variant={phase === "queued" ? "secondary" : "outline"}
			disabled={!linked || phase === "loading" || phase === "queued"}
			aria-label={`${t(GET_LABEL[phase])}: ${item.release?.title ?? item.title}`}
			className={cn("shrink-0 rounded-full font-semibold", small ? "h-6.5 px-2.5 text-[12px]" : "h-8 px-3.5 text-[13px]")}
		>
			{phase === "queued" && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}
			{t(GET_LABEL[phase])}
		</Button>
	);
}

/** You already have it, or it is on its way: said where Get was, and it opens in Downloads. */
export function Yours({ onDisk, title, small = false }: { onDisk: OnDisk; title: string } & Sized): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { state, pct, torrentId } = onDisk;
	const here = state === "here";
	const label = state === "arriving" ? intl.formatNumber(pct / 100, { style: "percent" }) : t(`home.release.${state}`);

	return (
		<Link
			to={`/Downloads?t=${torrentId}`}
			aria-label={`${state === "arriving" ? t("home.release.arriving", { pct }) : label}: ${title}`}
			className={cn(
				PILL,
				"overflow-hidden",
				small ? "h-6.5 px-2.5 text-[12px]" : "h-8 px-3 text-[12.5px]",
				here ? "bg-primary/12 text-primary hover:bg-primary/20" : "bg-foreground/8 text-foreground hover:bg-foreground/14",
			)}
		>
			{state === "arriving" && (
				<span
					aria-hidden
					className="absolute inset-0 origin-left bg-primary/25 transition-transform duration-1000 ease-linear"
					style={{ transform: `scaleX(${pct / 100})` }}
				/>
			)}
			{here && <HardDriveIcon aria-hidden weight="duotone" className="size-3.5" />}
			<span className="relative">{label}</span>
		</Link>
	);
}

/** Opens a finished download's folder. Never give it one the Safety Check holds. `named` says so on the button, where there is room. */
export function FolderAction({ torrentId, title, named = false, small = false }: { torrentId: number; title: string; named?: boolean } & Sized): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			title={t("downloads.menu.folder")}
			aria-label={`${t("downloads.menu.folder")}: ${title}`}
			onClick={(): void => void revealDownload(torrentId, t("downloads.folder.missing"))}
			className={cn(
				PILL,
				"z-10 justify-center bg-foreground/8 hover:bg-foreground/15 hover:text-foreground",
				named ? "h-8 px-3.5 text-[13px] text-foreground" : cn("text-muted-foreground", small ? "size-6.5" : "size-8"),
			)}
		>
			<FolderOpenIcon aria-hidden weight="bold" className={small ? "size-3.5" : "size-4"} />
			{named && t("downloads.menu.folder")}
		</button>
	);
}

/** The qualities one release is listed in. `onPick` gets the title of the release behind the one pressed. */
export function QualityChoice({ item, onPick, small = false }: { item: HomeBlockItem; onPick: (title: string) => void } & Sized): ReactNode {
	// Hooks
	const t = useT();

	return (
		<fieldset data-looks aria-label={t("home.release.quality")} className={cn("flex gap-0.5 rounded-full p-0.5", !small && "bg-foreground/[0.06]")}>
			{(item.versions ?? []).map(({ release, parsed }) => {
				const on = release.title === item.release?.title;
				return (
					<button
						type="button"
						aria-pressed={on}
						key={release.infohash ?? release.title}
						onClick={(): void => onPick(release.title)}
						className={cn(
							FOCUS_RING,
							"h-5.5 rounded-full text-[11.5px] font-semibold transition-colors",
							small ? "px-1.5" : "px-2",
							on ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "hover:text-foreground",
						)}
					>
						{qualityTags(parsed)[0]}
					</button>
				);
			})}
		</fieldset>
	);
}
