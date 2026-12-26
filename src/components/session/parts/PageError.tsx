import Button from "@/components/ui/animated/form/button/index.tsx";
import { useLocation, useNavigate, useRouteError } from "react-router";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

const FACES: ReadonlyArray<string> = ["(×_×)", "(@_@;)", "(・_・;)"];
/** What browsers say when the code of a page could not be fetched. React keeps that failure, so only a reload asks again. */
const NOT_LOADED = /dynamically imported module|module script|failed to fetch/i;

/**
 * What a page shows when it breaks. It is the page's `errorElement`, so the sidebar and every other page keep working.
 *
 * @example
 * ```tsx
 * { path: "/Library", element: <LibraryPage />, errorElement: <PageError /> }
 * ```
 */
export default function PageError(): ReactNode {
	// Hooks
	const t = useT();
	const error = useRouteError();
	const location = useLocation();
	const navigate = useNavigate();

	// Constants
	const why = error instanceof Error ? error.message : String(error);

	// Functions
	function retry(): void {
		if (NOT_LOADED.test(why)) window.location.reload();
		else void navigate(location, { replace: true });
	}

	return (
		<div role="alert" className="grid min-h-[70vh] place-items-center p-6">
			<KaomojiEmpty
				kind="page-error"
				faces={FACES}
				line={t("page.error")}
				hint={t("page.error.hint", { why })}
				action={
					<Button type="button" onClick={retry} className="h-10 rounded-full px-5 text-[13.5px]">
						{t("page.error.retry")}
					</Button>
				}
			/>
		</div>
	);
}
