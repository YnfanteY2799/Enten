import Button from "@/components/ui/animated/form/button/index.tsx";
import { MagnetIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

type DownloadsHeaderProps = {
	mode: Mode;
	onAdd: () => void;
};

/**
 * Page title row: mode eyebrow, Downloads 流, Add magnet.
 *
 * @example
 * ```tsx
 * <DownloadsHeader mode="anime" onAdd={openMagnet} />
 * ```
 */
export default function DownloadsHeader({ mode, onAdd }: DownloadsHeaderProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex items-end justify-between gap-6 pb-6">
			<div className="min-w-0">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
					{t(mode === "anime" ? "downloads.eyebrow.anime" : "downloads.eyebrow.manga")}
				</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{t("downloads.title")}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						流
					</span>
				</h1>
			</div>
			<Button size="lg" className="h-10 shrink-0 rounded-full px-4 text-[13.5px]" onClick={onAdd}>
				<MagnetIcon weight="bold" />
				{t("downloads.add")}
			</Button>
		</div>
	);
}
