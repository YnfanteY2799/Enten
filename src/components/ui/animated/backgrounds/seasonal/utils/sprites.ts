/** Small sumi-e stamps. Drawn in the current fill/stroke style. */

export function drawMaple(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(rot);
	// Irregular 3-front + 2-side lobes so it reads as a maple, not a star.
	const lobes: Array<[number, number, number]> = [
		[-0.95, 0.55, 0.72],
		[-0.55, 0.85, 0.92],
		[0, 1, 1],
		[0.55, 0.85, 0.92],
		[0.95, 0.55, 0.72],
	];
	ctx.beginPath();
	ctx.moveTo(0, size * 0.12);
	for (const [ang, mid, tip] of lobes) {
		const a = -Math.PI / 2 + ang;
		ctx.quadraticCurveTo(Math.cos(a) * size * mid * 0.55, Math.sin(a) * size * mid * 0.45, Math.cos(a) * size * tip * 0.85, Math.sin(a) * size * tip);
	}
	ctx.quadraticCurveTo(size * 0.12, size * 0.2, 0, size * 0.16);
	ctx.closePath();
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(0, size * 0.1);
	ctx.quadraticCurveTo(size * 0.05, size * 0.4, 0, size * 0.7);
	ctx.lineWidth = Math.max(0.6, size * 0.07);
	ctx.stroke();
	ctx.restore();
}

export function drawPetal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(rot);
	ctx.beginPath();
	ctx.moveTo(0, -size);
	ctx.bezierCurveTo(size * 0.7, -size * 0.4, size * 0.55, size * 0.55, 0, size * 0.7);
	ctx.bezierCurveTo(-size * 0.55, size * 0.55, -size * 0.7, -size * 0.4, 0, -size);
	ctx.fill();
	ctx.restore();
}

export function drawNote(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number, eighth: boolean): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(rot);
	ctx.beginPath();
	ctx.ellipse(0, size * 0.35, size * 0.42, size * 0.3, -0.5, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(size * 0.36, size * 0.3);
	ctx.lineTo(size * 0.36, -size * 0.95);
	ctx.lineWidth = Math.max(1, size * 0.12);
	ctx.stroke();

	if (eighth) {
		ctx.beginPath();
		ctx.moveTo(size * 0.36, -size * 0.95);
		ctx.quadraticCurveTo(size * 1.05, -size * 0.7, size * 0.7, -size * 0.15);
		ctx.lineWidth = Math.max(1, size * 0.1);
		ctx.stroke();
	}

	ctx.restore();
}

export function drawRails(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, alpha: number): void {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.globalAlpha = alpha;
	ctx.lineWidth = 1;
	const y = h * 0.82;
	ctx.beginPath();
	ctx.moveTo(0, y);
	ctx.lineTo(w, y);
	ctx.moveTo(0, y + 5);
	ctx.lineTo(w, y + 5);
	ctx.stroke();
	for (let x = 0; x < w + 8; x += 16) {
		ctx.beginPath();
		ctx.moveTo(x, y - 2);
		ctx.lineTo(x + 5, y + 7);
		ctx.stroke();
	}
	ctx.restore();
}

export function drawVending(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, glow: string, body: string): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.fillStyle = body;
	ctx.globalAlpha = 0.55;
	ctx.fillRect(-size * 0.35, -size, size * 0.7, size * 1.35);
	const g = ctx.createRadialGradient(0, -size * 0.15, 0, 0, -size * 0.15, size * 0.7);
	g.addColorStop(0, glow);
	g.addColorStop(1, "rgba(0,0,0,0)");
	ctx.fillStyle = g;
	ctx.globalAlpha = 0.45;
	ctx.beginPath();
	ctx.arc(0, -size * 0.15, size * 0.7, 0, Math.PI * 2);
	ctx.fill();
	ctx.globalAlpha = 0.7;
	ctx.fillStyle = glow;
	ctx.fillRect(-size * 0.22, -size * 0.7, size * 0.44, size * 0.7);
	ctx.restore();
}

export function drawNeonSign(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	size: number,
	color: string,
	font: string,
	flicker: number,
): void {
	ctx.save();
	ctx.font = `700 ${Math.round(size)}px ${font}`;
	ctx.textAlign = "left";
	ctx.textBaseline = "middle";
	ctx.shadowColor = color;
	ctx.shadowBlur = 18 * flicker;
	ctx.globalAlpha = 0.8 * flicker;
	ctx.fillStyle = color;
	ctx.fillText(text, x, y);
	ctx.shadowBlur = 0;
	ctx.globalAlpha = 1 * flicker;
	ctx.fillText(text, x, y);
	ctx.restore();
}
