import { SUB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

/**
 * A thin dark band around every sprite (fish, frogs, birds, blades): the cells next to a sprite drop their water
 * glyphs and dim their decor, so each silhouette stands clear of the water and of its neighbours.
 *
 * cov  — the cell holds a sprite: 1 a creature (fish, frog), 2 an egg element (blade, sword, bird)
 * halo — the highest sprite level within HALO_DX columns / HALO_DY rows, when it is above the cell's own: a water
 *        cell next to a fish gets 1, a fish next to a blade gets 2 (so egg elements stand clear of the fish too)
 */
export type SpriteHalo = {
	cov: Uint8Array;
	halo: Uint8Array;
	begin(cols: number, rows: number): void;
	/** mark every cell whose 2×2 block in a field is mostly covered */
	addField(d: Uint8ClampedArray, fw: number, level?: number): void;
	addCell(i: number, level?: number): void;
	finish(): void;
};

const HALO_DX = 2; // cells are narrow (9 × 14 px), so the band runs a little wider sideways
const HALO_DY = 1;
const COVER_A = 70;

export function createSpriteHalo(): SpriteHalo {
	let cols = 0;
	let rows = 0;
	const self: SpriteHalo = {
		cov: new Uint8Array(0),
		halo: new Uint8Array(0),
		begin(c: number, r: number) {
			cols = c;
			rows = r;
			const n = c * r;
			if (self.cov.length !== n) {
				self.cov = new Uint8Array(n);
				self.halo = new Uint8Array(n);
			} else self.cov.fill(0);
		},
		addField(d: Uint8ClampedArray, fw: number, level = 1) {
			const cov = self.cov;
			for (let r = 0; r < rows; r++) {
				const row = r * SUB * fw;
				for (let c = 0; c < cols; c++) {
					const o = (row + c * SUB) * 4 + 3;
					const o2 = o + fw * 4;
					// two of the four quarter-cells covered
					const n = (d[o] > COVER_A ? 1 : 0) + (d[o + 4] > COVER_A ? 1 : 0) + (d[o2] > COVER_A ? 1 : 0) + (d[o2 + 4] > COVER_A ? 1 : 0);
					const i = r * cols + c;
					if (n >= 2 && cov[i] < level) cov[i] = level;
				}
			}
		},
		addCell(i: number, level = 1) {
			if (self.cov[i] < level) self.cov[i] = level;
		},
		finish() {
			const { cov, halo } = self;
			halo.fill(0);
			for (let r = 0; r < rows; r++)
				for (let c = 0; c < cols; c++) {
					const lv = cov[r * cols + c];
					if (!lv) continue;
					const r0 = Math.max(0, r - HALO_DY);
					const r1 = Math.min(rows - 1, r + HALO_DY);
					const c0 = Math.max(0, c - HALO_DX);
					const c1 = Math.min(cols - 1, c + HALO_DX);
					for (let rr = r0; rr <= r1; rr++)
						for (let cc = c0; cc <= c1; cc++) {
							const j = rr * cols + cc;
							if (cov[j] < lv && halo[j] < lv) halo[j] = lv;
						}
				}
		},
	};
	return self;
}
