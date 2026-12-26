import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useHomeDesign } from "../utils/design.ts";
import useNow from "../utils/useNow.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type HomeTitleProps = {
	mode: Mode;
	/** Actions on the right. */
	children?: ReactNode;
};

const HOUR = 3_600_000;

/**
 * The title of Home as its design has it: the page header of every screen, one line with the date over the *Bento* tray, or the masthead
 * of the *Magazine*.
 *
 * @example
 * ```tsx
 * <HomeTitle mode="anime"><Button>…</Button></HomeTitle>
 * ```
 */
export default function HomeTitle({ mode, children }: HomeTitleProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const design = useHomeDesign();
	const now = useNow(HOUR);

	// Constants
	const eyebrow = t(`home.eyebrow.${mode}`);
	const date = (
		<time dateTime={new Date(now).toISOString().slice(0, 10)}>{intl.formatDate(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</time>
	);

	if (design === "bento") {
		return (
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1">
				<div className="flex min-w-0 items-center gap-3.5">
					<span
						aria-hidden
						className="grid size-12 shrink-0 place-items-center rounded-[15px] bg-primary font-heading text-[24px] font-bold text-primary-foreground"
					>
						家
					</span>
					<div className="min-w-0">
						<h1 className="font-heading text-[26px] leading-tight font-bold">{t("home.title")}</h1>
						<p className="text-[13px] text-muted-foreground">
							{eyebrow} · {date}
						</p>
					</div>
				</div>
				{children}
			</div>
		);
	}

	if (design === "magazine") {
		return (
			<div className="border-b-[5px] border-double border-foreground/80 pb-3">
				<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t-[5px] border-foreground/85 pt-3 text-[12.5px] font-medium text-foreground/75">
					<span>{date}</span>
					{children}
				</div>
				<div className="flex items-end justify-between gap-6 overflow-hidden">
					<h1 className="font-heading text-[clamp(4rem,11vw,9rem)] leading-[0.95] font-bold tracking-[-0.045em]">{t("home.title")}</h1>
					<p className="flex shrink-0 items-end gap-4 pb-3 text-right max-md:hidden">
						<span className="text-[14px] font-semibold">{eyebrow}</span>
						<span aria-hidden className="font-heading text-[clamp(3rem,6vw,5rem)] leading-none font-bold text-primary">
							{mode === "anime" ? "動画" : "漫画"}
						</span>
					</p>
				</div>
			</div>
		);
	}

	return (
		<PageHeader title={t("home.title")} mark="家" eyebrow={eyebrow}>
			{children}
		</PageHeader>
	);
}
