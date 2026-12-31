import type { Unit } from "@/api/Library/index.ts";

/** A chapter or a volume that is here, or the numbers of those that are not. */
export type ShelfRow = { unit: Unit; file: number } | { missing: Array<number> };

type Group = { kind: "volume" | "chapter"; rows: Array<ShelfRow> };

/** The chapters and volumes in order. Those that are missing one after the other are one row, and what is still to come is none. */
export function shelfRows(units: ReadonlyArray<Unit>): Array<Group> {
	return (
		(["volume", "chapter"] as const)
			.map((kind) => {
				const rows: Array<ShelfRow> = [];
				for (const unit of units.filter((one) => one.kind === kind).sort((a, b) => a.number - b.number)) {
					if (unit.file && !unit.file.missing) rows.push({ unit, file: unit.file.id });
					else if (unit.state === "missing" && !unit.skipped) {
						const last = rows[rows.length - 1];
						if (last && "missing" in last) last.missing.push(unit.number);
						else rows.push({ missing: [unit.number] });
					}
				}
				return { kind, rows };
			})
			// Nothing of that kind is here: then its gaps say nothing either.
			.filter(({ rows }) => rows.some((row) => "unit" in row))
	);
}
