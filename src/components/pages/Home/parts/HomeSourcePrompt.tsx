import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type HomeSourcePromptProps = { sourceName: string; onAccept: () => void; onDismiss: () => void };

/**
 * Dismissible prompt after the first source: add source_latest to Home?
 *
 * @example
 * ```tsx
 * <HomeSourcePrompt sourceName={name} onAccept={add} onDismiss={dismiss} />
 * ```
 */
export default function HomeSourcePrompt({ sourceName, onAccept, onDismiss }: HomeSourcePromptProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3.5">
			<p className="min-w-0 text-[13.5px] text-foreground">{t("home.prompt.source", { name: sourceName })}</p>
			<div className="flex shrink-0 gap-2">
				<Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={onDismiss}>
					{t("home.prompt.dismiss")}
				</Button>
				<Button type="button" size="sm" className="rounded-full" onClick={onAccept}>
					{t("home.prompt.accept")}
				</Button>
			</div>
		</div>
	);
}
