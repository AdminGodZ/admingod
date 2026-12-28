// What the canvases of the void share: the hero's creature, the black hole
// and the footer all draw one or more shaders over their whole canvas, with
// the same smoke in them.

const vertexShader = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

// How many cells of noise fit across the noise texture before it repeats.
const noiseCells = "16.0";
const noiseSide = 512;

// Smoke-like noise, drawn once into a texture that repeats seamlessly. The
// shaders look it up many times per pixel, which would be far too much to
// work out again each time.
const noiseShader = `
precision highp float;
uniform float side;

float random(vec2 cell, float seed) {
  vec2 p = fract(cell * vec2(0.12334, 0.45621) + seed);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y * 95.43);
}

float cloud(vec2 p, float cells, float seed) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(random(mod(cell, cells), seed),
        random(mod(cell + vec2(1.0, 0.0), cells), seed), f.x),
    mix(random(mod(cell + vec2(0.0, 1.0), cells), seed),
        random(mod(cell + vec2(1.0, 1.0), cells), seed), f.x),
    f.y);
}

float smoke(vec2 p, float seed) {
  float cells = ${noiseCells};
  float sum = 0.0;
  float weight = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    sum += weight * cloud(p * cells, cells, seed + float(octave) * 0.17);
    cells *= 2.0;
    weight *= 0.5;
  }
  return sum / 0.9375;
}

void main() {
  vec2 p = gl_FragCoord.xy / side;
  gl_FragColor = vec4(smoke(p, 0.31), smoke(p, 0.73), 0.0, 1.0);
}`;

// For the shaders that use the smoke. It repeats every 16 units.
export const smokeLookup = `
uniform sampler2D noise;
vec2 smoke(vec2 p) { return texture2D(noise, p / ${noiseCells}).rg; }`;

export const randomLookup = `
float random(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}`;

// Resolves once the graphics driver has built the program. That can take a
// while the first time, and asking for the result any earlier would make the
// whole page wait for it.
const isBuilt = async (gl: WebGLRenderingContext, program: WebGLProgram) => {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");

  while (
    parallel &&
    !gl.isContextLost() &&
    !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)
  ) {
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  return Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
};

const createProgram = async (gl: WebGLRenderingContext, fragment: string) => {
  const program = gl.createProgram();

  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexShader],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }

  gl.bindAttribLocation(program, 0, "corner");
  gl.linkProgram(program);
  if (!(await isBuilt(gl, program))) return null;

  const locations = new Map<string, WebGLUniformLocation | null>();
  const locate = (name: string) => {
    let location = locations.get(name);
    if (location === undefined) {
      location = gl.getUniformLocation(program, name);
      locations.set(name, location);
    }
    return location;
  };

  return {
    use: () => gl.useProgram(program),
    set: (name: string, x: number, y?: number) =>
      y === undefined
        ? gl.uniform1f(locate(name), x)
        : gl.uniform2f(locate(name), x, y),
    setTexture: (name: string, unit: number, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(locate(name), unit);
    },
  };
};

type Program = NonNullable<Awaited<ReturnType<typeof createProgram>>>;

// Builds some fragment shaders for a canvas. Resolves to null where there is
// no real graphics chip to draw them: whatever stands in for the canvas is
// the better choice there.
export const createPainter = async <Name extends string>(
  canvas: HTMLCanvasElement,
  shaders: Record<Name, string>,
) => {
  const gl = canvas.getContext("webgl", {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;

  const names = Object.keys(shaders) as Name[];
  const [noiseProgram, ...built] = await Promise.all(
    [noiseShader, ...names.map((name) => shaders[name])].map((shader) =>
      createProgram(gl, shader),
    ),
  );
  if (!noiseProgram || built.includes(null)) return null;
  const programs = Object.fromEntries(
    names.map((name, index) => [name, built[index]]),
  ) as Record<Name, Program>;

  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const drawInto = (
    framebuffer: WebGLFramebuffer | null,
    width: number,
    height: number,
  ) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const createTexture = (wrap: number) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  };

  // A square texture that can be drawn into.
  const createTarget = (side: number, wrap: number) => {
    const texture = createTexture(wrap);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      side,
      side,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture, framebuffer };
  };

  const noise = createTarget(noiseSide, gl.REPEAT);
  noiseProgram.use();
  noiseProgram.set("side", noiseSide);
  drawInto(noise.framebuffer, noiseSide, noiseSide);

  return {
    gl,
    programs,
    noise: noise.texture,
    createTexture,
    createTarget,
    drawInto,
    // Gives the canvas as many pixels as it needs for a size on the page.
    resize: (width: number, height: number, scale: number) => {
      const across = Math.max(1, Math.round(width * scale));
      const down = Math.max(1, Math.round(height * scale));
      if (canvas.width !== across) canvas.width = across;
      if (canvas.height !== down) canvas.height = down;
    },
    drawOnCanvas: () => drawInto(null, canvas.width, canvas.height),
  };
};

export const approach = (
  value: number,
  target: number,
  rate: number,
  dt: number,
) => value + (target - value) * (1 - Math.exp(-rate * dt));
