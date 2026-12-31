import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { ArrowsClockwiseIcon, FilmStripIcon } from "@phosphor-icons/react";
import useOpenVideo from "@/components/session/utils/useOpenVideo.ts";
import { WINDOWS } from "@/components/session/utils/players.ts";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import AddFilesMenu from "./AddFilesMenu.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * Page title row: "Library 書庫", *Open a video* (anime, where Enten can play), *Add files* and *Scan now*. In a narrow window they go under the title.
 *
 * @example
 * ```tsx
 * <LibraryHeader mode="anime" scanning={false} onScan={scan} />
 * ```
 */
export default function LibraryHeader({ mode, scanning, onScan }: { mode: Mode; scanning: boolean; onScan: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const video = useOpenVideo();

	return (
		<PageHeader title={t("nav.library")} mark="書庫" eyebrow={t("library.eyebrow", { mode })} className="flex-wrap gap-y-4">
			<div className="flex flex-wrap gap-2">
				{mode === "anime" && WINDOWS && (
					<Button
						size="lg"
						variant="ghost"
						data-open-video
						onClick={(): void => void video.pick()}
						className="h-10 shrink-0 rounded-full border border-border px-4 text-[13.5px]"
					>
						<FilmStripIcon weight="bold" />
						{t("watch.open")}
					</Button>
				)}
				<AddFilesMenu
					className={cn(
						FOCUS_RING,
						"inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/5 data-popup-open:bg-foreground/5",
					)}
				/>
				<Button size="lg" variant="ghost" onClick={onScan} disabled={scanning} className="h-10 shrink-0 rounded-full border border-border px-4 text-[13.5px]">
					<RefreshIcon icon={ArrowsClockwiseIcon} busy={scanning} className="size-4" />
					{t(scanning ? "library.scan.busy" : "library.scan.now")}
				</Button>
			</div>
		</PageHeader>
	);
}
