import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sourceTone } from "../utils/index.ts";
import HealthDot from "./HealthDot.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceSheetProps = {
	busy: boolean;
	onTest: () => void;
	onRemove: () => void;
	source: Source | null;
	testNote: string | null;
	onOpenChange: (open: boolean) => void;
	onEnabledChange: (enabled: boolean) => void;
};

const TYPE_LABEL: Record<Source["type"], string> = { rss: "RSS", torznab: "Torznab", json: "JSON", html: "HTML", wasm: "WASM" };

const HEALTH_MESSAGE: Record<Source["health"], string> = {
	ok: "sources.sheet.health.ok",
	slow: "sources.sheet.health.slow",
	failing: "sources.sheet.health.failing",
};

function healthCopy(source: Source, t: (id: string) => string): string {
	if (!source.enabled) return t("sources.sheet.health.off");
	return t(HEALTH_MESSAGE[source.health]);
}

/**
 * Per-source right sheet: status, enable, test, remove. Prefs / Try a search need planned IPC.
 *
 * @example
 * ```tsx
 * <SourceSheet source={selected} busy={false} testNote={null} onOpenChange={close} onTest={test} onRemove={remove} onEnabledChange={setOn} />
 * ```
 */
export default function SourceSheet(props: SourceSheetProps): ReactNode {
	// Props
	const { source, busy, testNote, onOpenChange, onTest, onRemove, onEnabledChange } = props;

	// Hooks
	const t = useT();

	// Constants
	const open = source !== null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				{source && (
					<>
						<Header>
							<Title className="flex items-center gap-2.5 font-heading text-[24px] font-bold">
								<HealthDot tone={sourceTone(source)} />
								<span className="min-w-0 truncate">{source.name}</span>
							</Title>
							<Description>
								{TYPE_LABEL[source.type]}
								{source.unsigned ? ` · ${t("setup.sources.unsigned")}` : ""}
								{source.repoUrl ? ` · ${source.repoUrl}` : ""}
							</Description>
						</Header>
						<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 pb-3">
							<section className="rounded-2xl border border-border/70 bg-card/60 p-4">
								<p className="text-[13.5px] leading-relaxed text-muted-foreground">{healthCopy(source, t)}</p>
								{testNote && (
									<p role="status" className="mt-2 text-[13px] text-foreground tabular-nums">
										{testNote}
									</p>
								)}
								<div className="mt-3">
									<Button type="button" variant="outline" size="sm" disabled={busy} className="rounded-full" onClick={onTest}>
										{t("sources.sheet.check")}
									</Button>
								</div>
							</section>
							<section className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[14px] font-medium">{t("sources.sheet.use")}</div>
									<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.useHint")}</p>
								</div>
								<Switch checked={source.enabled} disabled={busy} ariaLabel={t("sources.sheet.use")} onCheckedChange={onEnabledChange} />
							</section>
							{/* ponytail: Try a search / prefs / Move titles need planned IPC (sources_try_search, sources_set_prefs). */}
							<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.later")}</p>
						</div>
						<Footer className="justify-between">
							<Button type="button" variant="ghost" disabled={busy} className="rounded-full text-destructive" onClick={onRemove}>
								{t("sources.sheet.remove")}
							</Button>
							<Button type="button" className="rounded-full" onClick={(): void => onOpenChange(false)}>
								{t("sources.sheet.done")}
							</Button>
						</Footer>
					</>
				)}
			</Content>
		</Dialog>
	);
}
