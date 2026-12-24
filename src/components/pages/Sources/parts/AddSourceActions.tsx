import { Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LocalPlugin } from "../utils/useLocalPlugin.ts";
import type { FeedForm } from "@/utils/hooks/useFeedForm.ts";
import type { ReactNode } from "react";

function CancelButton(): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Close
			render={
				<Button type="button" variant="ghost" className="rounded-full px-3">
					{t("sources.add.cancel")}
				</Button>
			}
		/>
	);
}

/** Footer buttons while adding a local plugin. */
export function LocalActions({ local, busy }: { local: LocalPlugin; busy: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<CancelButton />
			<Button type="button" size="lg" disabled={busy || !local.path} className="h-11 rounded-full px-6" onClick={(): void => void local.install()}>
				{local.busy ? t("sources.add.localBusy") : local.looksInside ? t("sources.file.lookInside") : t("sources.add.localInstall")}
			</Button>
		</>
	);
}

/** Footer buttons while adding a feed: Test, then Add. A failed test blocks Add until the address changes. */
export function FeedActions({ feed, busy }: { feed: FeedForm; busy: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const urlReady = feed.url.trim().length > 0;

	return (
		<>
			<Button type="button" variant="secondary" disabled={busy || !urlReady} className="rounded-full" onClick={(): void => void feed.test()}>
				{feed.busy === "test" ? t("setup.sources.feedTesting") : t("setup.sources.feedTest")}
			</Button>
			<div className="flex items-center gap-2">
				<CancelButton />
				<Button
					size="lg"
					type="button"
					className="h-11 rounded-full px-6"
					onClick={(): void => void feed.add()}
					disabled={busy || !urlReady || (feed.result !== null && !feed.result.ok)}
				>
					{feed.busy === "add" ? t("setup.sources.feedAdding") : t("sources.add.submit")}
				</Button>
			</div>
		</>
	);
}
