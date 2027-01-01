import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type RepoAddBoxProps = {
	url: string;
	/** What was added last. */
	status: string | null;
	looking: boolean;
	disabled: boolean;
	onLook: () => void;
	onUrl: (next: string) => void;
};

/**
 * The address of a repository to add, and *Look inside*.
 *
 * @example
 * ```tsx
 * <RepoAddBox url={repoUrl} status={null} looking={false} disabled={false} onLook={lookInside} onUrl={setRepoUrl} />
 * ```
 */
export default function RepoAddBox({ url, status, looking, disabled, onLook, onUrl }: RepoAddBoxProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
			<Input
				label={t("setup.sources.repoUrl")}
				onValueChange={onUrl}
				labelPlacement="outside-top"
				placeholder="https://…"
				spellCheck={false}
				autoComplete="off"
				value={url}
			/>
			<div className="flex flex-wrap gap-2">
				<Button type="button" disabled={disabled || !url.trim()} className="rounded-full" onClick={onLook}>
					{looking ? t("sources.repos.looking") : t("sources.repos.lookInside")}
				</Button>
			</div>
			{status && (
				<p role="status" className="text-[13px] text-foreground">
					{status}
				</p>
			)}
		</div>
	);
}
