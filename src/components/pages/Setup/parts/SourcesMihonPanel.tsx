import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import type { ReactNode } from "react";

type SourcesMihonPanelProps = {
	busy: boolean;
	mihonBusy: boolean;
	mihonNote: string | null;
	onPick: () => void;
};

/**
 * Mihon / Aniyomi backup pick stub for Setup sources.
 */
export default function SourcesMihonPanel({ busy, mihonBusy, mihonNote, onPick }: SourcesMihonPanelProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
			<p className="text-[13px] leading-relaxed text-muted-foreground">{t("setup.sources.mihonHint")}</p>
			<Button type="button" disabled={busy} onClick={onPick}>
				{mihonBusy ? t("setup.sources.mihonBusy") : t("setup.sources.mihonPick")}
			</Button>
			{mihonNote && (
				<p role="status" className="text-[13px] text-muted-foreground">
					{mihonNote}
				</p>
			)}
		</div>
	);
}