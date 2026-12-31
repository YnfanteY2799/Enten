import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { BookOpenIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { bookLabel, rangesText } from "../utils/words.ts";
import useShield from "@/utils/hooks/useShield.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Link } from "react-router";

import type { ReaderNext, ReaderSession } from "@/api/Reader/index.ts";
import type { ReactNode } from "react";

type EndCardProps = {
	session: ReaderSession;
	onNext: (next: ReaderNext) => void;
	onBack: () => void;
};

const PILL = `${RING} inline-flex h-10 items-center gap-2 rounded-full px-5 text-[14px] font-semibold whitespace-nowrap`;

/**
 * After the last page: what comes next, and what is missing before it. It never goes on over a chapter that is not here without saying so.
 *
 * @example
 * ```tsx
 * <EndCard session={session} onNext={open} onBack={leave} />
 * ```
 */
export default function EndCard({ session, onNext, onBack }: EndCardProps): ReactNode {
	// Hooks
	const t = useT();
	const shield = useShield("manga");

	// Constants
	const { series, unit, next } = session;
	const title = next && shield.titleOf({ ...next, seriesId: series?.id ?? 0, seen: false, next: true });
	const [missing] = next?.missing ?? [];

	return (
		<section
			data-read-end
			aria-label={t("reader.end")}
			className="w-full max-w-md rounded-3xl border border-white/15 bg-neutral-950 p-7 text-center text-white shadow-2xl shadow-black/40"
		>
			<p className="m-0 text-[13px] text-white/70">{unit ? t(next ? "reader.end.of" : "reader.end.lastOf", { unit: bookLabel(unit, t) }) : t("reader.end")}</p>
			{next ? (
				<>
					<h2 className="mt-2 mb-0 font-heading text-[24px] leading-tight font-bold">{bookLabel(next, t)}</h2>
					{title && <p className="mt-1 mb-0 text-[14.5px] text-pretty text-white/85">{title}</p>}
					{next.missing.length > 0 && (
						<p data-read-missing className="mt-3 mb-0 text-[13.5px] text-pretty text-amber-200">
							{t("reader.end.missing", { kind: next.kind, count: next.missing.length, list: rangesText(next.missing) })}
						</p>
					)}
				</>
			) : (
				<h2 className="mt-2 mb-0 font-heading text-[22px] leading-tight font-bold text-balance">{t("reader.end.last")}</h2>
			)}
			<div className="mt-6 flex flex-wrap justify-center gap-2">
				{next && (
					<button type="button" onClick={(): void => onNext(next)} className={`${PILL} bg-white text-black`}>
						<BookOpenIcon aria-hidden weight="fill" className="size-4.5" />
						{t("reader.read", { unit: bookLabel(next, t) })}
					</button>
				)}
				{next && series && missing !== undefined && (
					<Link to={`${seriesPath(series.id, missing)}&kind=${next.kind}`} className={`${PILL} border border-white/25 hover:bg-white/10`}>
						<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4" />
						{t("reader.end.find")}
					</Link>
				)}
				{!next && (
					<button type="button" onClick={onBack} className={`${PILL} bg-white text-black`}>
						{t("reader.end.back")}
					</button>
				)}
			</div>
		</section>
	);
}
