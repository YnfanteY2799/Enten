import { WATER_FRAG, WATER_VERT } from "./waterShader.ts";
import { surfaceAt } from "./waterLevel.ts";

/** A cover cut to the shape of its card. */
export type WaterPicture = OffscreenCanvas;

export type WaterFrame = {
	picture: WaterPicture | null;
	/** In CSS pixels. */
	width: number;
	height: number;
	/** Canvas pixels in one of them. */
	scale: number;
	/** Seconds. */
	time: number;
	/** 0 to 1: how high the water stands. */
	level: number;
	/** No two cards move together. */
	seed: number;
	/** 0 to 1: how much the pointer stirs it, and where, from the left. */
	stir: number;
	pointer: number;
};

type Uniform = "cover" | "covered" | "size" | "scale" | "time" | "rest" | "seed" | "stir" | "pointer";

/**
 * Paints the water of every card with one WebGL context: a page may only have a few, and a shelf has dozens of cards. Each frame is painted here and
 * copied to the canvas of its card.
 */
class WaterPainter {
	readonly #canvas: OffscreenCanvas;
	readonly #textures = new Map<WaterPicture, WebGLTexture>();
	readonly #gl: WebGL2RenderingContext;
	readonly #at: Record<Uniform, WebGLUniformLocation | null>;

	private constructor(canvas: OffscreenCanvas, gl: WebGL2RenderingContext, program: WebGLProgram) {
		this.#canvas = canvas;
		this.#gl = gl;
		const at = (name: Uniform): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
		this.#at = {
			cover: at("cover"),
			covered: at("covered"),
			size: at("size"),
			scale: at("scale"),
			time: at("time"),
			rest: at("rest"),
			seed: at("seed"),
			stir: at("stir"),
			pointer: at("pointer"),
		};
	}

	/** `null` where there is no WebGL2. */
	static create(): WaterPainter | null {
		const canvas = new OffscreenCanvas(1, 1);
		const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
		const program = gl?.createProgram();
		if (!gl || !program) return null;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, WATER_VERT],
			[gl.FRAGMENT_SHADER, WATER_FRAG],
		] as const) {
			const shader = gl.createShader(type);
			if (!shader) return null;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's `useProgram` is not a React hook.
		gl.useProgram(program);
		gl.bindVertexArray(gl.createVertexArray());
		return new WaterPainter(canvas, gl, program);
	}

	get lost(): boolean {
		return this.#gl.isContextLost();
	}

	#textureOf(picture: WaterPicture): WebGLTexture | null {
		const kept = this.#textures.get(picture);
		if (kept) return kept;
		const gl = this.#gl;
		const texture = gl.createTexture();
		if (!texture) return null;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		this.#textures.set(picture, texture);
		return texture;
	}

	forget(picture: WaterPicture): void {
		this.#gl.deleteTexture(this.#textures.get(picture) ?? null);
		this.#textures.delete(picture);
	}

	paint(target: CanvasRenderingContext2D, frame: WaterFrame): void {
		const gl = this.#gl;
		const canvas = this.#canvas;
		const { width: wide, height: high } = target.canvas;
		if (canvas.width < wide || canvas.height < high) {
			canvas.width = Math.max(canvas.width, wide);
			canvas.height = Math.max(canvas.height, high);
		}
		const texture = frame.picture && this.#textureOf(frame.picture);
		gl.viewport(0, 0, wide, high);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.uniform1i(this.#at.cover, 0);
		gl.uniform1f(this.#at.covered, texture ? 1 : 0);
		gl.uniform2f(this.#at.size, wide / frame.scale, high / frame.scale);
		gl.uniform1f(this.#at.scale, frame.scale);
		gl.uniform1f(this.#at.time, frame.time);
		gl.uniform1f(this.#at.rest, surfaceAt(frame.level, frame.width, frame.height));
		gl.uniform1f(this.#at.seed, frame.seed);
		gl.uniform1f(this.#at.stir, frame.stir);
		gl.uniform1f(this.#at.pointer, frame.pointer);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		target.clearRect(0, 0, wide, high);
		// WebGL's first row is the lowest one.
		target.drawImage(canvas, 0, canvas.height - high, wide, high, 0, 0, wide, high);
	}
}

let shared: WaterPainter | null | undefined;

/** The one painter, made again when the graphics card let go of it. `null`: there is none here. */
export function waterPainter(): WaterPainter | null {
	if (shared === undefined || shared?.lost) shared = WaterPainter.create();
	return shared;
}

/** Its texture is let go. Without a painter there is nothing to let go of. */
export function forgetPicture(picture: WaterPicture): void {
	if (shared && !shared.lost) shared.forget(picture);
}
