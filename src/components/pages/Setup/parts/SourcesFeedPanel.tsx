import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import type { SourcesFeedType, SourcesTestResult } from "@/api/Sources/index.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import type { ReactNode } from "react";

type SourcesFeedPanelProps = {
	feedUrl: string;
	onFeedUrlChange: (value: string) => void;
	feedType: SourcesFeedType;
	onFeedTypeChange: (next: SourcesFeedType) => void;
	busy: boolean;
	testBusy: boolean;
	addBusy: boolean;
	feedTest: SourcesTestResult | null;
	feedAdded: boolean;
	onTest: () => void;
	onAdd: () => void;
};

/**
 * Feed URL / type / Test / Add controls for Setup sources.
 */
export default function SourcesFeedPanel({
	feedUrl,
	onFeedUrlChange,
	feedType,
	onFeedTypeChange,
	busy,
	testBusy,
	addBusy,
	feedTest,
	feedAdded,
	onTest,
	onAdd,
}: SourcesFeedPanelProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
			<Input
				label={t("setup.sources.feedUrl")}
				labelPlacement="outside-top"
				value={feedUrl}
				onValueChange={onFeedUrlChange}
				placeholder="https://…"
				autoComplete="off"
				spellCheck={false}
			/>
			<div className="flex items-center justify-between gap-3">
				<p id="setup-feed-type" className="text-[13px] text-muted-foreground">
					{t("setup.sources.feedType")}
				</p>
				<Segmented
					size="sm"
					value={feedType}
					aria-labelledby="setup-feed-type"
					onValueChange={onFeedTypeChange}
					options={[
						{ value: "rss", label: "RSS" },
						{ value: "torznab", label: "Torznab" },
					]}
				/>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button type="button" variant="secondary" disabled={busy} onClick={onTest}>
					{testBusy ? t("setup.sources.feedTesting") : t("setup.sources.feedTest")}
				</Button>
				<Button type="button" disabled={busy || (feedTest !== null && !feedTest.ok)} onClick={onAdd}>
					{addBusy ? t("setup.sources.feedAdding") : t("setup.sources.feedAdd")}
				</Button>
			</div>
			{feedTest && (
				<p role="status" className={cn("text-[13px]", feedTest.ok ? "text-foreground" : "text-destructive")}>
					{feedTest.ok
						? t("setup.sources.feedTestOk", { count: feedTest.itemCount, ms: feedTest.latencyMs })
						: (feedTest.note ?? t("setup.sources.feedTestFail"))}
				</p>
			)}
			{feedAdded && (
				<p role="status" className="text-[13px] text-foreground">
					{t("setup.sources.feedAdded")}
				</p>
			)}
		</div>
	);
}
