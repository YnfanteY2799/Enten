import Button from "@/components/ui/animated/form/button/index.tsx";
import { MagnetIcon } from "@phosphor-icons/react";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";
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
		<PageHeader title={t("downloads.title")} mark="流" eyebrow={t(mode === "anime" ? "downloads.eyebrow.anime" : "downloads.eyebrow.manga")}>
			<Button size="lg" className="h-10 shrink-0 rounded-full px-4 text-[13.5px]" onClick={onAdd}>
				<MagnetIcon weight="bold" />
				{t("downloads.add")}
			</Button>
		</PageHeader>
	);
}
