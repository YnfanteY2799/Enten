import { categoriesOptions, libraryListOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { waitingDone, withDone } from "./utils/shelf.ts";
import useLibraryEdits from "./utils/useLibraryEdits.ts";
import useLibraryScan from "./utils/useLibraryScan.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useHiddenKeys } from "@/stores/undoStore.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "./utils/pointed.ts";
import { useSeveral, withSeveral } from "./utils/several.ts";
import { useQuery } from "@tanstack/react-query";

import LibraryHero from "./parts/hero/LibraryHero.tsx";
import LibraryHeader from "./parts/LibraryHeader.tsx";
import LibraryNotices from "./parts/LibraryNotices.tsx";
import UnsortedDialog from "./parts/UnsortedDialog.tsx";
import DuplicatesDialog from "./parts/duplicates/DuplicatesDialog.tsx";
import LostDialog from "./parts/lost/LostDialog.tsx";
import SpaceDialog from "./parts/space/SpaceDialog.tsx";
import QueueDialog from "./parts/queue/QueueDialog.tsx";
import HealthDialog from "./parts/health/HealthDialog.tsx";
import CareDialog from "./parts/care/CareDialog.tsx";
import CleanupDialog from "./parts/cleanup/CleanupDialog.tsx";
import LovedRow from "./parts/LovedRow.tsx";
import RemovedDialog from "./parts/removed/RemovedDialog.tsx";
import SharedDialog from "./parts/SharedDialog.tsx";
import ShareSeries from "./parts/ShareSeries.tsx";
import SeriesEditor from "./parts/SeriesEditor.tsx";
import ShelfLoading from "./parts/ShelfLoading.tsx";
import ShelfEmpty from "./parts/ShelfEmpty.tsx";
import BinDialog from "./parts/BinDialog.tsx";
import Shelf from "./parts/Shelf.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";

/**
 * Library: every series of one mode (D-79, D-80, D-82, D-84, D-85).
 *
 * Trap: what is on the shelf lives in the address, so Back undoes it and other screens can link to it: the tab (`?tab=`, `cat-<id>` for a
 * category, or `own-<id>` for a shelf of the user's own), the filter (see `readFilter`), the order (`?sort= &group=`), the settings sheet (`?settings=1`), the series that is edited
 * (`?edit=<id>`), shared (`?share=<id>`) or looked into (`?look=<id>`), what the hero shows (`?hero=`), *What you share* (`?shared=1`), *Duplicates* (`?duplicates=1`), what
 * needs a look (`?check=1`), the lost files (`?lost=1`), *Check files* (`?health=1`), *Free up space* (`?space=1`), *Recently removed* (`?removed=1`), the play queue (`?queue=1`), *Cleanup rules* (`?clean=1`, `cat-<id>` for one of a category) and *Unsorted* (`?unsorted=1`). How the cards look is a setting.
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
	const several = useSeveral((state) => state.waiting);
	const { data, error, isPending, refetch } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	// Only that they were asked for: without them, the tab in the address would open *All* for a moment.
	const { data: categories, isPending: naming } = useQuery({ ...categoriesOptions(mode), enabled: isTauriRuntime() });
	useAmbientFocus(null, "calm");

	// Memoized Constants
	const items = useMemo(() => {
		const waiting = waitingDone(hidden);
		return (data ?? [])
			.filter((item) => !hidden.has(`series-${item.seriesId}`))
			.map((item) => withSeveral(withDone(item, waiting.get(item.seriesId)), several));
	}, [data, hidden, several]);

	// Memoized Functions
	const closeShare = useCallback((): void => patchParams({ share: null }), [patchParams]);

	// Constants
	const hasHero = items.length > 0;
	const named = (key: string): LibraryItem | null => items.find((item) => String(item.seriesId) === params.get(key)) ?? null;

	const cleaning = params.get("clean");
	const shelf = categories?.find(({ id }) => `cat-${id}` === cleaning);

	// Effects
	// The hero must not open on a series of the other mode, or on what was pointed at an hour ago.
	useEffect(() => (): void => point(null), [point]);

	// Functions
	function openShared(): void {
		patchParams({ shared: "1" });
	}

	function openDuplicates(): void {
		patchParams({ duplicates: "1" });
	}

	/** One of what needs a look, or the list of all of it, which Back returns to. */
	function openCare(page: string): void {
		patchParams({ check: null, [page]: "1" }, { push: params.get("check") === "1" });
	}

	function openSpace(): void {
		patchParams({ space: "1" });
	}

	function openUnsorted(): void {
		patchParams({ unsorted: "1" });
	}

	function renderShelf(): ReactNode {
		if (error && !data)
			return (
				<div className="mt-6 flex flex-col items-start gap-3">
					<FormError>{`${t("library.failed")} ${ipcMessage(error, "")}`}</FormError>
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void refetch()}>
						{t("library.retry")}
					</Button>
				</div>
			);
		if (isPending || naming) return <ShelfLoading look={prefs.cardStyle[mode]} size={prefs.cardSize[mode]} />;
		if (items.length === 0) return <ShelfEmpty bare mode={mode} tab="all" />;
		return <Shelf mode={mode} items={items} edits={edits} prefs={prefs} onPrefs={patch} />;
	}

	return (
		<PageShell>
			<PageShell.Item>
				<LibraryHeader mode={mode} onScan={scan} scanning={scanning} />
			</PageShell.Item>
			<PageShell.Item key={mode}>
				<LibraryNotices mode={mode} offline={offline} onSort={hasHero ? null : openUnsorted} onCleaned={(): void => patchParams({ clean: "1" })} />
				{hasHero && (
					<LibraryHero
						mode={mode}
						items={items}
						edits={edits}
						onCare={openCare}
						onShared={openShared}
						follows={prefs.hoverCard}
						folded={prefs.heroFolded}
						onFold={(heroFolded): void => patch({ heroFolded })}
						onSpace={openSpace}
						onDuplicates={openDuplicates}
					/>
				)}
				{renderShelf()}
				{params.get("tab") === "favorites" && !isPending && <LovedRow mode={mode} />}
			</PageShell.Item>
			<UnsortedDialog mode={mode} open={params.get("unsorted") === "1"} onOpenChange={(open): void => patchParams({ unsorted: open ? "1" : null })} />
			<SeriesEditor item={named("edit")} edits={edits} onClose={(): void => patchParams({ edit: null })} />
			<SharedDialog items={items} open={params.get("shared") === "1"} onOpenChange={(open): void => patchParams({ shared: open ? "1" : null })} />
			<DuplicatesDialog
				mode={mode}
				items={items}
				open={params.get("duplicates") === "1"}
				onOpenChange={(open): void => patchParams({ duplicates: open ? "1" : null })}
			/>
			<LostDialog mode={mode} items={items} open={params.get("lost") === "1"} onOpenChange={(open): void => patchParams({ lost: open ? "1" : null })} />
			<HealthDialog mode={mode} open={params.get("health") === "1"} onOpenChange={(open): void => patchParams({ health: open ? "1" : null })} />
			<CareDialog
				mode={mode}
				items={items}
				onOpen={openCare}
				open={params.get("check") === "1"}
				onOpenChange={(open): void => patchParams({ check: open ? "1" : null })}
			/>
			<RemovedDialog mode={mode} open={params.get("removed") === "1"} onOpenChange={(open): void => patchParams({ removed: open ? "1" : null })} />
			<SpaceDialog mode={mode} open={params.get("space") === "1"} onOpenChange={(open): void => patchParams({ space: open ? "1" : null })} />
			<CleanupDialog
				mode={mode}
				open={cleaning === "1" || shelf !== undefined}
				only={shelf ? { seriesId: null, collectionId: shelf.id, name: shelf.name } : null}
				onOpenChange={(open): void => patchParams({ clean: open ? "1" : null })}
			/>
			<QueueDialog open={params.get("queue") === "1" && mode === "anime"} onOpenChange={(open): void => patchParams({ queue: open ? "1" : null })} />
			<ShareSeries item={named("share")} onClose={closeShare} />
			<BinDialog item={binning} onClose={closeBin} onBin={(item): void => void bin(item)} />
		</PageShell>
	);
}
