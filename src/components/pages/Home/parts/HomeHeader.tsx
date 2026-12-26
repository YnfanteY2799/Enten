import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";
import HomeTitle from "./HomeTitle.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * Page title row: mode eyebrow, Home 家, and *Customize*, which opens the builder.
 *
 * @example
 * ```tsx
 * <HomeHeader mode="anime" />
 * ```
 */
export default function HomeHeader({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	return (
		<HomeTitle mode={mode}>
			<Button type="button" size="lg" variant="outline" className="h-10 rounded-full px-4 text-[13.5px]" onClick={(): void => void navigate("/Home/Sections")}>
				<SlidersHorizontalIcon aria-hidden weight="bold" className="size-4" />
				{t("home.customize")}
			</Button>
		</HomeTitle>
	);
}
