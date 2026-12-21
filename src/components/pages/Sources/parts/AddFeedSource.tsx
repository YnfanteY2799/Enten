import { KeyIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { FeedForm } from "@/utils/hooks/useFeedForm.ts";
import type { ReactNode } from "react";

type AddFeedSourceProps = {
	feed: FeedForm;
	name: string;
	apiKey: string;
	/** Torznab also asks for an API key. */
	torznab: boolean;
	onNameChange: (name: string) => void;
	onApiKeyChange: (apiKey: string) => void;
};

/**
 * RSS and Torznab panel of the Add source dialog: address, API key, name, and the last test result.
 *
 * @example
 * ```tsx
 * <AddFeedSource feed={feed} torznab={false} name={name} apiKey="" onNameChange={setName} onApiKeyChange={setApiKey} />
 * ```
 */
export default function AddFeedSource({ feed, name, apiKey, torznab, onNameChange, onApiKeyChange }: AddFeedSourceProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<Input
				size="lg"
				radius="lg"
				value={feed.url}
				autoComplete="off"
				spellCheck={false}
				onValueChange={feed.changeUrl}
				labelPlacement="outside-top"
				label={torznab ? t("sources.add.torznabUrl") : t("sources.add.feedUrl")}
				startContent={<LinkSimpleIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
				placeholder={torznab ? t("sources.add.torznabPlaceholder") : t("sources.add.feedPlaceholder")}
			/>
			{torznab && (
				<Input
					size="lg"
					radius="lg"
					value={apiKey}
					type="password"
					autoComplete="off"
					spellCheck={false}
					onValueChange={onApiKeyChange}
					labelPlacement="outside-top"
					label={t("sources.add.apiKey")}
					description={t("sources.add.apiKeyHint")}
					placeholder={t("sources.add.apiKeyPlaceholder")}
					startContent={<KeyIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
				/>
			)}
			<Input
				size="lg"
				radius="lg"
				autoComplete="off"
				spellCheck={false}
				value={name}
				labelPlacement="outside-top"
				label={t("sources.add.name")}
				onValueChange={onNameChange}
				placeholder={t("sources.add.namePlaceholder")}
			/>
			{feed.result?.ok && (
				<p role="status" className="text-[13px] leading-relaxed text-foreground">
					{t("setup.sources.feedTestOk", { count: feed.result.itemCount, ms: feed.result.latencyMs })}
				</p>
			)}
		</>
	);
}
