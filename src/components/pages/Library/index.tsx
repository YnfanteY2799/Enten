import { libraryListOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useEffect, useMemo, type ReactNode } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { parseTab, type ShelfTab } from "./utils/shelf.ts";
import useLibraryEdits from "./utils/useLibraryEdits.ts";
import useLibraryScan from "./utils/useLibraryScan.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import OriginalLibrary from "./designs/OriginalLibrary.tsx";
import { useHiddenKeys } from "@/stores/undoStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "./utils/pointed.ts";
import { useQuery } from "@tanstack/react-query";

import LibraryNotices from "./parts/LibraryNotices.tsx";
import UnsortedDialog from "./parts/UnsortedDialog.tsx";
import LibraryHeader from "./parts/LibraryHeader.tsx";
import FlowLibrary from "./designs/FlowLibrary.tsx";
import Rc18Library from "./designs/Rc18Library.tsx";
import DesignSwitch from "./parts/DesignSwitch.tsx";
import ShelfLoading from "./parts/ShelfLoading.tsx";
import ShelfEmpty from "./parts/ShelfEmpty.tsx";
import BinDialog from "./parts/BinDialog.tsx";

import type { ShelfLook } from "./parts/ShelfFace.tsx";

/**
 * Library: every series of one mode, in one of three designs (F154). Quick edit, *Scan now* and *Unsorted* are the same in all of them.
 *
 * Trap: the tab (`?tab=`), the tag (`?tag=`), the card styles (`?gallery=1`) and *Unsorted* (`?unsorted=1`) live in the address, so the
 * sidebar and other screens can link to them. Layout, sort, design and card style are settings.
 *
 * @example
 * ```tsx
 * <Route path="/Library" element={<LibraryPage />} />
 * ```
 */
export default function LibraryPage(): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const hidden = useHiddenKeys();
	const [params, patchParams] = useUrlParams();
	const { value: prefs, patch } = useSettingsSlice("library");
	const { edits, binning, closeBin, bin } = useLibraryEdits(mode);
	const { scan, scanning, offline } = useLibraryScan(mode);
	const point = usePointed((state) => state.point);
	const { data, error, isPending, refetch } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	useAmbientFocus(null, "calm");

	// Memoized Constants
	const items = useMemo(() => (data ?? []).filter((item) => !hidden.has(`series-${item.seriesId}`)), [data, hidden]);

	// Constants
	const { design } = prefs;
	const look: ShelfLook = design === "flow" ? prefs.cardStyle[mode] : design === "rc18" ? "rc18" : "book";
	const shelf = {
		mode,
		items,
		prefs,
		edits,
		onPrefs: patch,
		tag: params.get("tag"),
		tab: parseTab(params.get("tab")),
		onTag: (tag: string | null): void => patchParams({ tag }),
		onTab: (tab: ShelfTab): void => patchParams({ tab: tab === "all" ? null : tab }),
	};

	// Effects
	// The hero must not open on a series of the other mode, or on what was pointed at an hour ago.
	useEffect(() => (): void => point(null), [point]);

	// Functions
	function renderShelf(): ReactNode {
		if (error && !data)
			return (
				<div className="flex flex-col items-start gap-3">
					<FormError>{`${t("library.failed")} ${ipcMessage(error, "")}`}</FormError>
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void refetch()}>
						{t("library.retry")}
					</Button>
				</div>
			);
		if (isPending) return <ShelfLoading look={look} hero={design !== "rc18"} />;
		if (items.length === 0) return <ShelfEmpty bare mode={mode} tab="all" />;
		if (design === "rc18") return <Rc18Library {...shelf} />;
		if (design === "original") return <OriginalLibrary {...shelf} />;
		return <FlowLibrary {...shelf} gallery={params.get("gallery") === "1"} onGallery={(open): void => patchParams({ gallery: open ? "1" : null })} />;
	}

	return (
		<PageShell>
			<PageShell.Item>
				<DesignSwitch value={design} onChange={(next): void => patch({ design: next })} />
				<LibraryHeader mode={mode} design={design} items={data ? items : null} scanning={scanning} onScan={scan} />
				<LibraryNotices mode={mode} offline={offline} onSort={(): void => patchParams({ unsorted: "1" })} />
			</PageShell.Item>
			<PageShell.Item key={`${mode}-${design}`}>{renderShelf()}</PageShell.Item>
			<UnsortedDialog mode={mode} open={params.get("unsorted") === "1"} onOpenChange={(open): void => patchParams({ unsorted: open ? "1" : null })} />
			<BinDialog item={binning} onClose={closeBin} onBin={(item): void => void bin(item)} />
		</PageShell>
	);
}
