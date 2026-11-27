export interface WaveSim {
	/** The height field the cell pass reads. `ensure` reallocates it and `step` swaps buffers, so read it fresh each frame. */
	readonly height: Float32Array;
	readonly cols: number;
	readonly rows: number;
	/** (Re)allocate the field when the grid size changed. */
	ensure(cols: number, rows: number): void;
	/** Push the surface down in a soft disc (a drop, a fin stroke); the ring grows from it. */
	splash(x: number, y: number, amp: number, radius: number): void;
	/** Advance the surface at a fixed 60 Hz (at most 3 steps a frame). */
	step(dt: number, level: number, lively: boolean, cols: number, rows: number): void;
}

/** A small damped 2-D wave equation over the cell grid (waterIntensity medium / high), used only for gentle refraction. */
export function createWaveSim(cellWidth: number, cellHeight: number): WaveSim {
	let simCols = 0;
	let simRows = 0;
	let hCur = new Float32Array(0);
	let hPrev = new Float32Array(0);
	let accumulated = 0;

	function ensure(cols: number, rows: number): void {
		if (simCols === cols && simRows === rows) return;
		simCols = cols;
		simRows = rows;
		hCur = new Float32Array(cols * rows);
		hPrev = new Float32Array(cols * rows);
	}

	function splash(x: number, y: number, amp: number, radius: number): void {
		if (!simCols) return;
		const c0 = x / cellWidth;
		const r0 = y / cellHeight;
		const rc = radius / cellWidth;
		const rr = radius / cellHeight;
		const ca = Math.max(1, Math.floor(c0 - rc));
		const cb = Math.min(simCols - 2, Math.ceil(c0 + rc));
		const ra = Math.max(1, Math.floor(r0 - rr));
		const rb = Math.min(simRows - 2, Math.ceil(r0 + rr));
		for (let r = ra; r <= rb; r++)
			for (let c = ca; c <= cb; c++) {
				const dx = (c + 0.5 - c0) / rc;
				const dy = (r + 0.5 - r0) / rr;
				const d2 = dx * dx + dy * dy;
				if (d2 < 1) {
					// displace both buffers: a dip at rest, which then rings outward (no huge initial velocity)
					const v = amp * (1 - d2) * (1 - d2);
					hCur[r * simCols + c] -= v;
					hPrev[r * simCols + c] -= v;
				}
			}
	}

	function step(dt: number, level: number, lively: boolean, cols: number, rows: number): void {
		ensure(cols, rows);
		accumulated = Math.min(accumulated + dt, 3 / 60);
		const surfaceSpeed = (level === 2 ? 150 : 120) * (lively ? 1.1 : 1);
		const kx = (surfaceSpeed / 60 / cellWidth) ** 2;
		const ky = (surfaceSpeed / 60 / cellHeight) ** 2;
		const damp = level === 2 ? 0.986 : 0.983;
		const stride = simCols;
		while (accumulated >= 1 / 60) {
			accumulated -= 1 / 60;
			for (let r = 1; r < simRows - 1; r++) {
				let i = r * stride + 1;
				for (let c = 1; c < stride - 1; c++, i++) {
					const h = hCur[i];
					hPrev[i] = (2 * h - hPrev[i] + kx * (hCur[i - 1] + hCur[i + 1] - 2 * h) + ky * (hCur[i - stride] + hCur[i + stride] - 2 * h)) * damp;
				}
			}
			// soft reflection at the edges: the border follows its neighbour, a little weaker
			for (let c = 0; c < stride; c++) {
				hPrev[c] = hPrev[stride + c] * 0.55;
				hPrev[(simRows - 1) * stride + c] = hPrev[(simRows - 2) * stride + c] * 0.55;
			}
			for (let r = 0; r < simRows; r++) {
				hPrev[r * stride] = hPrev[r * stride + 1] * 0.55;
				hPrev[r * stride + stride - 1] = hPrev[r * stride + stride - 2] * 0.55;
			}
			const swapped = hPrev;
			hPrev = hCur;
			hCur = swapped;
		}
	}

	return {
		get height(): Float32Array {
			return hCur;
		},
		get cols(): number {
			return simCols;
		},
		get rows(): number {
			return simRows;
		},
		ensure,
		splash,
		step,
	};
}
