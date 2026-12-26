import { sourcesTrySearch, type TrySearchResult } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { failWords, sentenceStart } from "../utils/index.ts";
import { useState, type ReactNode } from "react";
import { formatSizeBytes, ipcMessage } from "@/utils/functions/helpers.ts";

type SourceSheetTrySearchProps = { sourceId: string; disabled: boolean };

const PREVIEW_LIMIT = 5;
/** Soft cap so a long release name can’t push the right sheet wider. */
const TITLE_MAX = 72;

function clipTitle(name: string): string {
	return name.length <= TITLE_MAX ? name : `${name.slice(0, TITLE_MAX - 1)}…`;
}

/**
 * F83 "Try a search here": one real search against this source only, up to five preview rows.
 */
export default function SourceSheetTrySearch({ sourceId, disabled }: SourceSheetTrySearchProps): ReactNode {
	// State
	const [query, setQuery] = useState<string>("");
	const [busy, setBusy] = useState<boolean>(false);
	const [result, setResult] = useState<TrySearchResult | null>(null);

	// Hooks
	const t = useT();
	const { locale } = useIntl();

	// Constants
	const more = result !== null && result.ok ? Math.max(0, result.total - result.items.length) : 0;

	// Functions
	async function run(): Promise<void> {
		const q = query.trim();
		if (!q || busy || disabled) return;
		setBusy(true);
		try {
			setResult(await sourcesTrySearch(sourceId, q));
		} catch (cause) {
			setResult({
				ok: false,
				ms: 0,
				total: 0,
				items: [],
				releases: [],
				resolutions: [],
				newestOnly: false,
				error: ipcMessage(cause, t("sources.sheet.try.error")),
			});
		} finally {
			setBusy(false);
		}
	}

	return (
		<section className="min-w-0">
			<h3 className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">{t("sources.sheet.try.title")}</h3>

			<div className="mt-3 flex min-w-0 items-center gap-2">
				<div className="min-w-0 flex-1">
					<Input
						value={query}
						size="sm"
						radius="full"
						isDisabled={disabled || busy}
						placeholder={t("sources.sheet.try.placeholder")}
						aria-label={t("sources.sheet.try.title")}
						onValueChange={setQuery}
						onKeyDown={(event): void => {
							if (event.key === "Enter" && !event.nativeEvent.isComposing) void run();
						}}
					/>
				</div>
				<Button
					type="button"
					variant="secondary"
					size="sm"
					disabled={disabled || busy || !query.trim()}
					className="h-8 shrink-0 rounded-full px-3.5 shadow-none"
					onClick={(): void => void run()}
				>
					{busy ? t("sources.sheet.try.running") : t("sources.sheet.try.run")}
				</Button>
			</div>

			{result && (
				<div role="status" className="mt-3 min-w-0 overflow-hidden rounded-[14px] border border-border/60 px-4 py-3.5">
					{result.ok ? (
						<>
							<p className="text-[13px] font-semibold text-foreground">{t("sources.sheet.try.summary", { ms: result.ms, total: result.total })}</p>
							{result.newestOnly && <p className="mt-1 text-[12.5px] text-muted-foreground">{t("sources.sheet.try.newestOnly")}</p>}
							{result.items.length > 0 && (
								<ul className="mt-2.5 min-w-0 space-y-2">
									{result.items.slice(0, PREVIEW_LIMIT).map((item) => {
										const meta = [item.quality, item.sizeBytes === null ? "" : formatSizeBytes(item.sizeBytes)].filter(Boolean).join(" · ");
										const title = clipTitle(item.name);
										return (
											<li key={`${item.name}:${item.group}`} className="flex min-w-0 items-baseline gap-3 text-[12.5px]">
												<span className="min-w-0 flex-1 truncate text-foreground/90" title={item.name}>
													{title}
												</span>
												{meta && <span className="shrink-0 text-muted-foreground tabular-nums">{meta}</span>}
											</li>
										);
									})}
								</ul>
							)}
							{more > 0 && <p className="mt-2 text-[12.5px] text-muted-foreground">{t("sources.sheet.try.more", { n: more })}</p>}
						</>
					) : (
						<p title={result.error ?? undefined} className="text-[13px] text-destructive">
							{sentenceStart(failWords(result.reason, result.error, t) ?? t("sources.sheet.try.error"), locale)}
						</p>
					)}
				</div>
			)}
		</section>
	);
}
