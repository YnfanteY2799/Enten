/** One triangle over the whole card. */
export const WATER_VERT = `#version 300 es
void main() {
	vec2 at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
	gl_Position = vec4(at, 0.0, 1.0);
}`;

/**
 * A cover standing in a glass tank. From the top: the cover as it is, the surface of the water seen from a little above, and under it the cover
 * bent by the waves, losing its red first and then its light with the depth, with caustics, rays and bubbles.
 *
 * Everything is measured in CSS pixels from the top left. `k` is how large the card is, so a small one has small waves.
 */
export const WATER_FRAG = `#version 300 es
precision highp float;

uniform sampler2D cover;
uniform float covered;
uniform vec2 size;
uniform float scale;
uniform float time;
uniform float rest;
uniform float seed;
uniform float stir;
uniform float pointer;
out vec4 color;

const vec3 SHALLOW = vec3(0.20, 0.55, 0.60);
const vec3 DEEP = vec3(0.015, 0.13, 0.20);
const vec3 LIGHT = vec3(0.86, 0.98, 0.96);

float hash(float n) {
	return fract(sin(n * 127.1 + seed * 3.7) * 43758.5453);
}

float swell(float x, float t, float k) {
	float u = x / k;
	float wave = sin(u * 0.041 + t * 1.05 + seed) * 1.5 + sin(u * 0.079 - t * 1.5 + seed * 2.3) * 0.85 + sin(u * 0.17 + t * 2.2) * 0.32;
	float far = abs(x - pointer) / k;
	return (wave * (1.25 + stir * 0.5) + stir * 2.4 * sin(far * 0.15 - t * 5.5) * exp(-far * 0.022)) * k;
}

vec2 spot(vec2 cell, float t) {
	vec2 h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3))) + seed) * 43758.5453);
	return 0.5 + 0.42 * sin(t + 6.28318 * h);
}

/* Bright where two moving cells touch. */
float net_of(vec2 at, float t) {
	at += 0.24 * vec2(sin(at.y * 2.3 + t * 0.9), cos(at.x * 2.1 - t * 0.7)) + 0.09 * vec2(sin(at.y * 5.3 - t), cos(at.x * 4.7 + t * 1.2));
	vec2 cell = floor(at);
	vec2 in_cell = at - cell;
	float first = 9.0;
	float second = 9.0;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 step_to = vec2(float(x), float(y));
			float away = length(step_to + spot(cell + step_to, t) - in_cell);
			second = min(second, max(first, away));
			first = min(first, away);
		}
	}
	return 1.0 - smoothstep(0.0, 0.55, second - first);
}

/* Light bent by the waves meets in a moving net. Two of them over each other: one alone looks like broken glass. */
float caustic(vec2 at, float t) {
	float wide = net_of(at, t);
	float fine = net_of(at * 1.63 + 4.7, t * 1.25 + 2.0);
	return pow(wide * 0.62 + fine * 0.5, 3.0);
}

vec3 picture(vec2 at, float blur) {
	return textureLod(cover, clamp(at / size, 0.004, 0.996), blur).rgb;
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;
	float k = clamp(size.x / 170.0, 0.3, 1.6);
	float soft = 0.75 / scale;

	float front = rest + swell(p.x, time, k);
	/* The far side of the tank: higher on the card, and its waves are smaller and come later. */
	float back = rest - 6.5 * k + swell(p.x * 0.92 + 37.0, time * 0.93 + 1.9, k) * 0.55;
	back = min(back, front - 1.6 * k);

	float inside = smoothstep(back - soft, back + soft, p.y);
	if (inside <= 0.0) {
		color = vec4(0.0);
		return;
	}

	/* Under water */
	float down = max(0.0, p.y - front);
	float depth = down / size.x;
	float calm = smoothstep(0.0, 26.0 * k, down);
	vec2 u = p / k;
	vec2 bend = vec2(
		sin(u.y * 0.085 + time * 1.35 + seed) * 2.1 + sin(u.y * 0.21 - time * 1.9 + u.x * 0.05) * 0.95 + sin((u.x + u.y) * 0.047 + time * 0.8) * 1.5,
		sin(u.x * 0.07 - time * 1.1 + seed) * 1.2 + sin(u.y * 0.13 + u.x * 0.09 + time * 1.6) * 0.8
	) * k * (0.75 + 0.25 * calm) * (1.0 + stir * 0.35);
	/* What stands in water looks closer and broken off at the surface. */
	vec2 seen = vec2(size.x * 0.5 + (p.x - size.x * 0.5) * 0.94 + 2.5 * k, p.y - down * 0.035) + bend;
	float blur = 0.35 + depth * 0.9;
	vec3 water = mix(SHALLOW, DEEP, 1.0 - exp(-depth * 1.35));
	vec3 under = water;
	if (covered > 0.5) {
		under = vec3(picture(seen + vec2(0.7 * k, 0.0), blur).r, picture(seen, blur).g, picture(seen - vec2(0.7 * k, 0.0), blur).b);
		under *= exp(-(depth + 0.10) * vec3(1.0, 0.24, 0.17));
		under = mix(under, water, 0.14 + 0.38 * (1.0 - exp(-depth * 0.95)));
		/* From below, the surface is a mirror for what lies close under it. */
		float mirror = exp(-down / (5.0 * k));
		under = mix(under, picture(vec2(seen.x, front + 5.0 * k - down), 2.0) * vec3(0.45, 0.8, 0.85), mirror * 0.45);
	}
	float net = caustic(vec2(p.x + bend.x, p.y * 1.25) / (34.0 * k) + seed * 1.3, time * 0.95 + seed);
	under += LIGHT * net * (0.07 + under * 0.62) * exp(-depth * 1.25) * smoothstep(0.0, 10.0 * k, down);
	float slant = (p.x + down * 0.32) / k;
	float rays = (0.5 + 0.5 * sin(slant * 0.052 + sin(time * 0.31 + seed) * 1.4)) * (0.5 + 0.5 * sin(slant * 0.121 - time * 0.42 + seed));
	rays += 0.35 * pow(0.5 + 0.5 * sin(slant * 0.27 + time * 0.6), 3.0);
	under += LIGHT * rays * 0.20 * exp(-depth * 1.7);

	/* Bubbles: each climbs in its own time, wavers, grows a little and is gone at the surface. */
	float tall = size.y - front;
	for (int n = 0; n < 5; n++) {
		float id = float(n) + 1.0;
		float life = fract(time * (0.09 + 0.07 * hash(id)) + hash(id + 7.0));
		float r = (1.0 + 1.5 * hash(id + 3.0)) * k * (0.75 + 0.45 * life);
		vec2 mid = vec2(
			size.x * (0.12 + 0.76 * hash(id + 11.0 + floor(time * (0.09 + 0.07 * hash(id)) + hash(id + 7.0)))) + sin(time * 2.6 + id * 2.0) * 1.7 * k,
			size.y + r - life * (tall + r)
		);
		vec2 off = (p - mid) / r;
		float away = length(off);
		float ball = smoothstep(1.0 + soft / r, 1.0 - soft / r, away);
		float rim = ball * smoothstep(0.45, 1.0, away);
		float glint = smoothstep(0.42, 0.1, length(off - vec2(-0.36, -0.40)));
		under += LIGHT * (rim * 0.42 + glint * 0.75 * ball) * step(8.0 * k, tall);
	}

	/* The surface between its two edges: it mirrors what stands over it, more the flatter it is looked at. */
	float across = clamp((p.y - back) / max(0.001, front - back), 0.0, 1.0);
	vec3 top = mix(SHALLOW * 1.05, SHALLOW * 0.62, across);
	if (covered > 0.5) {
		vec2 up = vec2(p.x + sin(p.y / k * 1.5 + time * 2.0 + u.x * 0.09) * 2.6 * k, back - (p.y - back) * 2.2 - 2.0 * k);
		top = mix(top, picture(up, 2.2) * vec3(0.78, 1.0, 1.02), 0.52 - 0.22 * across);
	}
	float shine = sin(u.x * 0.115 + time * 1.2 + across * 2.2) * sin(u.x * 0.047 - time * 0.75 + seed);
	top += LIGHT * smoothstep(0.42, 0.95, shine) * 0.55 * (1.0 - 0.5 * across);

	float below = smoothstep(front - soft, front + soft, p.y);
	vec3 paint = mix(top, under, below);
	float solid = covered > 0.5 ? 1.0 : mix(0.80, 0.62 + 0.2 * (1.0 - exp(-depth)), below);

	/* Where the water climbs the glass: a bright line with a dark one under it. The far edge is faint. */
	float spark = 0.62 + 0.38 * sin(u.x * 0.06 - time * 1.3 + seed * 1.7);
	paint = mix(paint, DEEP, 0.38 * exp(-pow((p.y - front - 1.9 * k) / (1.2 * k), 2.0)));
	paint = mix(paint, LIGHT, 0.92 * spark * exp(-pow((p.y - front) / max(0.62 * k, soft), 2.0)));
	paint = mix(paint, LIGHT, 0.45 * exp(-pow((p.y - back) / max(0.5 * k, soft), 2.0)));

	float alpha = inside * solid;
	color = vec4(clamp(paint, 0.0, 1.0) * alpha, alpha);
}`;
