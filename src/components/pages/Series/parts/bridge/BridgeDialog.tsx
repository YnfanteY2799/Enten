import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import useBridge, { type Bridge } from "../../utils/useBridge.ts";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SeriesCover from "../SeriesCover.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";

/** When nobody knows how long the manga is. */
const MOST = 5000;

type FormProps = { page: SeriesPageModel; bridge: Bridge; onClose: () => void };

function Form({ page, bridge, onClose }: FormProps): ReactNode {
	const { detail } = page;
	const { link, other } = bridge;
	const manga = detail.mode === "manga" ? detail.series : other.series;

	// State
	const [last, setLast] = useState<number>(link?.coveredThrough ?? 1);

	// Hooks
	const t = useT();
	const { save, busy } = useBridge(page);

	// Functions
	async function keep(coveredThrough: number | null): Promise<void> {
		await save(bridge, coveredThrough);
		onClose();
	}

	return (
		<>
			<div className="mt-5 flex items-center gap-4">
				<SeriesCover series={other.series} className="aspect-2/3 w-16 shrink-0 rounded-[12px] shadow-none" />
				<div className="min-w-0">
					<p className="line-clamp-2 text-[15px] font-semibold">{other.series.title}</p>
					<div className="mt-2.5 flex flex-wrap items-center gap-3">
						<span aria-hidden className="text-[14px]">
							{t("series.bridge.field")}
						</span>
						<NumberStepper min={1} step={1} value={last} onChange={setLast} ariaLabel={t("series.bridge.field")} max={Math.max(manga.chapters ?? MOST, last)} />
					</div>
				</div>
			</div>
			<Footer className="mt-6 items-center justify-end gap-2">
				{link && (
					<button
						type="button"
						disabled={busy}
						onClick={(): void => void keep(null)}
						className={cn(FOCUS_RING, "me-auto h-9 rounded-full px-3.5 text-[13px] font-medium text-foreground/75 hover:bg-foreground/8 hover:text-foreground")}
					>
						{t("series.bridge.forget")}
					</button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button type="button" disabled={busy} onClick={(): void => void keep(last)} className="h-9 rounded-full px-5 text-[13px]">
					{t("series.bridge.save")}
				</Button>
			</Footer>
		</>
	);
}

/**
 * *Where the anime ends* (F53), at `?bridge=` with the `seriesKey` of the other one: the last chapter it tells, in the user's words.
 *
 * @example
 * ```tsx
 * <BridgeDialog page={page} />
 * ```
 */
export default function BridgeDialog({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();
	const { bridges } = useBridge(page);
	const [params, patchParams] = useUrlParams();

	// Constants
	const bridge = bridges.find(({ other }) => seriesKey(other.series) === params.get("bridge")) ?? null;

	// Functions
	function close(): void {
		patchParams({ bridge: null });
	}

	return (
		<Dialog open={bridge !== null} onOpenChange={(next): void => (next ? undefined : close())}>
			<Content size="sm" dismissible backdrop="blur" position="center" open={bridge !== null} onOpenChange={(next): void => (next ? undefined : close())}>
				<Header className="gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.bridge.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("series.bridge.lead")}</Description>
				</Header>
				{bridge && <Form key={seriesKey(bridge.other.series)} page={page} bridge={bridge} onClose={close} />}
			</Content>
		</Dialog>
	);
}
