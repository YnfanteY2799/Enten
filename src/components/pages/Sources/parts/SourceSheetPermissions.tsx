import { sourcesPermissionsOptions, type Source } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";

import type { ReactNode } from "react";

type SourceSheetPermissionsProps = { source: Source };

/**
 * *What it may do* (sources-page.md §5, item 6; F86): what runs the source, who signed it, the only hosts it may reach,
 * and the two things it never gets (your files, a login). Reads `sources_permissions`.
 *
 * Trap: a feed added in Enten has no signer and is not *Unsigned* either: it says *Added by you*.
 *
 * @example
 * ```tsx
 * <SourceSheetPermissions source={source} />
 * ```
 */
export default function SourceSheetPermissions({ source }: SourceSheetPermissionsProps): ReactNode {
	// Hooks
	const t = useT();
	const { data: permissions } = useQuery({ ...sourcesPermissionsOptions(source.id), enabled: isTauriRuntime() });

	// Constants
	const signer = permissions?.signer ?? null;
	const unsigned = permissions?.unsigned ?? source.unsigned;
	const hosts = permissions?.hosts ?? [];

	return (
		<section className="space-y-2.5" data-test="sheet-permissions">
			<div className="text-[14px] font-medium">{t("sources.sheet.may.title")}</div>
			<ul className="divide-y divide-border/50 rounded-2xl bg-foreground/[0.025] px-4 text-[13px] ring-1 ring-border/50">
				<Fact label={t("sources.sheet.may.runs")}>{t(`sources.sheet.may.runner.${source.type}`)}</Fact>
				<Fact label={t("sources.sheet.may.signature")}>
					{signer ? (
						<span>
							{t("sources.sheet.may.signed")} <span className="font-mono text-[12px] text-foreground/80">{signer}</span>
						</span>
					) : unsigned ? (
						<span className="text-amber-700 dark:text-amber-400">{t("sources.sheet.may.unsigned")}</span>
					) : (
						t("sources.sheet.may.yours")
					)}
				</Fact>
				{hosts.length > 0 && (
					<Fact label={t("sources.sheet.may.hosts")}>
						<span className="flex flex-wrap gap-1">
							{hosts.map((host) => (
								<span key={host} className="rounded-md bg-foreground/[0.05] px-1.5 py-0.5 font-mono text-[11.5px] text-foreground/80">
									{host}
								</span>
							))}
						</span>
						<span className="mt-1 block text-[12px] text-muted-foreground">{t("sources.sheet.may.hostsHint")}</span>
					</Fact>
				)}
				<Fact label={t("sources.sheet.may.files")}>{t("sources.sheet.may.noFiles")}</Fact>
				<Fact label={t("sources.sheet.may.logins")}>{t("sources.sheet.may.noLogins")}</Fact>
			</ul>
		</section>
	);
}

type FactProps = { label: string; children: ReactNode };

/** One line of the summary: what, then the answer. */
function Fact({ label, children }: FactProps): ReactNode {
	return (
		<li className="grid grid-cols-[6.5rem_1fr] gap-3 py-2.5">
			<span className="text-muted-foreground">{label}</span>
			<span className="min-w-0 text-foreground/90">{children}</span>
		</li>
	);
}
