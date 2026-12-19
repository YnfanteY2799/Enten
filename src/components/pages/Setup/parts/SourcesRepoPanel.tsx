import Input from "@/components/ui/animated/form/input/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { RepoAddResult } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourcesRepoPanelProps = {
	repoUrl: string;
	onRepoUrlChange: (value: string) => void;
	busy: boolean;
	repoBusy: boolean;
	unsignedPrompt: boolean;
	repoAdded: RepoAddResult | null;
	onAdd: (confirmUnsigned: boolean) => void;
};

/**
 * Repository URL + add / confirm-unsigned controls for Setup sources.
 */
export default function SourcesRepoPanel(props: SourcesRepoPanelProps): ReactNode {
	// Props
	const { repoUrl, onRepoUrlChange, busy, repoBusy, unsignedPrompt, repoAdded, onAdd } = props;

	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
			<Input
				label={t("setup.sources.repoUrl")}
				onValueChange={onRepoUrlChange}
				labelPlacement="outside-top"
				placeholder="https://…"
				spellCheck={false}
				autoComplete="off"
				value={repoUrl}
			/>
			<div className="flex flex-wrap gap-2">
				<Button type="button" disabled={busy} onClick={(): void => onAdd(false)}>
					{repoBusy ? t("setup.sources.repoBusy") : t("setup.sources.repoAdd")}
				</Button>
				{unsignedPrompt && (
					<Button type="button" variant="secondary" disabled={busy} onClick={(): void => onAdd(true)}>
						{t("setup.sources.repoConfirmUnsigned")}
					</Button>
				)}
			</div>
			{repoAdded && (
				<p role="status" className="text-[13px] text-foreground">
					{t("setup.sources.repoAdded", {
						name: repoAdded.name,
						count: repoAdded.pluginCount,
						signed: repoAdded.signed ? t("setup.sources.signed") : t("setup.sources.unsigned"),
					})}
				</p>
			)}
		</div>
	);
}
