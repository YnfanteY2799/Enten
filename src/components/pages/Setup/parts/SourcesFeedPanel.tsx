import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SourcesFeedType } from "@/api/Sources/index.ts";
import type { FeedForm } from "@/utils/hooks/useFeedForm.ts";
import type { ReactNode } from "react";

type SourcesFeedPanelProps = {
	/** Any Sources request is running, not only this form's. */
	busy: boolean;
	added: boolean;
	feed: FeedForm;
	type: SourcesFeedType;
	onUrlChange: (url: string) => void;
	onTypeChange: (type: SourcesFeedType) => void;
};

/**
 * Feed URL / type / Test / Add controls for Setup sources.
 */
export default function SourcesFeedPanel({ busy, added, feed, type, onUrlChange, onTypeChange }: SourcesFeedPanelProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
			<Input
				value={feed.url}
				autoComplete="off"
				spellCheck={false}
				placeholder="https://…"
				labelPlacement="outside-top"
				onValueChange={onUrlChange}
				label={t("setup.sources.feedUrl")}
			/>
			<div className="flex items-center justify-between gap-3">
				<p id="setup-feed-type" className="text-[13px] text-muted-foreground">
					{t("setup.sources.feedType")}
				</p>
				<Segmented
					size="sm"
					value={type}
					onValueChange={onTypeChange}
					aria-labelledby="setup-feed-type"
					options={[
						{ value: "rss", label: "RSS" },
						{ value: "torznab", label: "Torznab" },
					]}
				/>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button type="button" variant="secondary" disabled={busy} onClick={(): void => void feed.test()}>
					{feed.busy === "test" ? t("setup.sources.feedTesting") : t("setup.sources.feedTest")}
				</Button>
				<Button type="button" disabled={busy || (feed.result !== null && !feed.result.ok)} onClick={(): void => void feed.add()}>
					{feed.busy === "add" ? t("setup.sources.feedAdding") : t("setup.sources.feedAdd")}
				</Button>
			</div>
			{feed.result && (
				<p role="status" className={cn("text-[13px]", feed.result.ok ? "text-foreground" : "text-destructive")}>
					{feed.result.ok
						? t("setup.sources.feedTestOk", { count: feed.result.itemCount, ms: feed.result.latencyMs })
						: (feed.result.note ?? t("setup.sources.feedTestFail"))}
				</p>
			)}
			{added && (
				<p role="status" className="text-[13px] text-foreground">
					{t("setup.sources.feedAdded")}
				</p>
			)}
		</div>
	);
}
