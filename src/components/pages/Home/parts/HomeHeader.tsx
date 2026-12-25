import Button from "@/components/ui/animated/form/button/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type HomeHeaderProps = { mode: Mode; editing: boolean; onToggleEdit: () => void; onReset: () => void };

const PILL = "h-10 rounded-full px-4 text-[13.5px]";

/**
 * Page title row: mode eyebrow, Home 家, *Sections* (the builder) and *Customize*, which turns into *Reset* and *Done*.
 *
 * @example
 * ```tsx
 * <HomeHeader mode="anime" editing={false} onToggleEdit={…} onReset={…} />
 * ```
 */
export default function HomeHeader({ mode, editing, onToggleEdit, onReset }: HomeHeaderProps): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	return (
		<PageHeader title={t("home.title")} mark="家" eyebrow={t(`home.eyebrow.${mode}`)}>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
				{editing && (
					<Button type="button" variant="ghost" size="lg" className={PILL} onClick={onReset}>
						{t("home.reset")}
					</Button>
				)}
				<Button type="button" size="lg" variant="outline" className={PILL} onClick={(): void => void navigate("/Home/Sections")}>
					{t("home.sections")}
				</Button>
				<Button type="button" size="lg" variant={editing ? "default" : "outline"} className={PILL} onClick={onToggleEdit}>
					{t(editing ? "home.done" : "home.customize")}
				</Button>
			</div>
		</PageHeader>
	);
}
