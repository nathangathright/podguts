import scene from "./folds.json";

export type FilmFormat = keyof typeof scene.formats;
type Grid = (typeof scene.formats)[FilmFormat];
interface Layer {
  atlas: HTMLImageElement;
  film: HTMLImageElement;
  grid: Grid;
}
export interface ScenePlayer {
  canvas: HTMLCanvasElement;
  titleCanvas?: HTMLCanvasElement;
  resize?(width: number, height: number, titleWidth: number, titleHeight: number): void;
  draw(frame: number): void;
  dispose(): void;
}

export async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = vec2(.5 + .5 * position.x, .5 - .5 * position.y);
  gl_Position = vec4(position, 0., 1.);
}`;

// Both layers share one context, viewport and draw call. Each character map
// stores successive instants at adjacent scanlines of the same scene row.
const fragment = `
precision highp float;
varying vec2 uv;
struct Layer {
  vec2 grid;
  vec2 filmTexel;
  vec2 atlasTexel;
  float instants;
  vec2 origin;
};
uniform Layer folds, letters;
uniform sampler2D foldFilm, foldAtlas, titleFilm, titleAtlas;
uniform vec2 crop, titleScale, vignetteRadius;
uniform vec4 vignette;
const vec3 paper = vec3(8.,9.,12.)/255.;

vec4 printCell(sampler2D film, sampler2D atlas, Layer layer, vec2 local) {
  vec2 cell = local * layer.grid;
  vec2 address = layer.origin + floor(cell) * vec2(1., layer.instants) + .5;
  vec2 entry = floor(texture2D(film, address * layer.filmTexel).rg * 255. + .5);
  vec2 tile = vec2(${scene.cellWidth}., ${scene.cellHeight}.);
  vec2 pixel = entry * tile + clamp(fract(cell) * tile, vec2(.5), tile - .5);
  return texture2D(atlas, pixel * layer.atlasTexel);
}

void main() {
  vec2 centered = uv - .5;
  vec3 background = printCell(foldFilm, foldAtlas, folds, centered * crop + .5).rgb;
  float dist = length(centered / vignetteRadius);
  float shade = mix(vignette.z, vignette.w, clamp((dist - vignette.x)/(vignette.y-vignette.x), 0., 1.));
  shade *= 1. - clamp((dist-vignette.y)/(1.-vignette.y), 0., 1.);
  vec3 color = mix(paper, background, .68 * (1.-shade));
  vec2 local = centered * titleScale + .5;
  if (all(greaterThanEqual(local, vec2(0.))) && all(lessThan(local, vec2(1.)))) {
    vec4 title = printCell(titleFilm, titleAtlas, letters, local);
    color = mix(color, title.rgb, title.a);
  }
  gl_FragColor = vec4(color, 1.);
}`;

export function createScenePlayer(folds: Layer, letters: Layer, portrait: boolean): ScenePlayer | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (gl) {
    const maxSide = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if ([folds.film, folds.atlas, letters.film, letters.atlas].every(img => Math.max(img.width, img.height) <= maxSide)) {
      const scene = createGpuScene(gl, canvas, folds, letters, portrait);
      if (scene) return scene;
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  const background = createCanvasPlayer(folds.atlas, folds.film, folds.grid, false);
  if (!background) return null;
  const title = createCanvasPlayer(letters.atlas, letters.film, letters.grid, true);
  if (!title) { background.dispose(); return null; }
  return {
    canvas: background.canvas,
    titleCanvas: title.canvas,
    draw(frame) { background.draw(frame); title.draw(frame); },
    dispose() { background.dispose(); title.dispose(); },
  };
}

function createGpuScene(gl: WebGLRenderingContext, canvas: HTMLCanvasElement, folds: Layer, letters: Layer, portrait: boolean): ScenePlayer | null {
  const program = gl.createProgram()!;
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const location = (name: string) => gl.getUniformLocation(program, name);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(position);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const textures: WebGLTexture[] = [];

  function upload(name: string, image: HTMLImageElement, filter: number, format: number) {
    const unit = textures.length;
    const texture = gl.createTexture()!;
    textures.push(texture);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, image);
    gl.uniform1i(location(name), unit);
  }

  function configure(name: string, layer: Layer) {
    const instants = Math.ceil(scene.frames / layer.grid.across);
    gl.uniform2f(location(name + ".grid"), layer.grid.columns, layer.grid.rows);
    gl.uniform2f(location(name + ".filmTexel"), 1/layer.film.width, 1/layer.film.height);
    gl.uniform2f(location(name + ".atlasTexel"), 1/layer.atlas.width, 1/layer.atlas.height);
    gl.uniform1f(location(name + ".instants"), instants);
    const origin = location(name + ".origin");
    return (frame: number) => gl.uniform2f(origin, Math.floor(frame/instants)*layer.grid.columns, frame%instants);
  }
  upload("foldFilm", folds.film, gl.NEAREST, gl.RGB);
  upload("foldAtlas", folds.atlas, gl.LINEAR, gl.RGB);
  upload("titleFilm", letters.film, gl.NEAREST, gl.RGB);
  upload("titleAtlas", letters.atlas, gl.LINEAR, gl.RGBA);
  const poseFolds = configure("folds", folds);
  const poseLetters = configure("letters", letters);
  const crop = location("crop");
  const titleScale = location("titleScale");
  gl.uniform2f(location("vignetteRadius"), portrait ? .87 : .65, .49);
  if (portrait) gl.uniform4f(location("vignette"), .05, .66, 238/255, 171/255);
  else gl.uniform4f(location("vignette"), 0, .52, 232/255, 184/255);
  const nativeWidth = folds.grid.columns * scene.cellWidth;
  const nativeHeight = folds.grid.rows * scene.cellHeight;
  const titleAspect = letters.grid.columns * scene.cellWidth / (letters.grid.rows * scene.cellHeight);

  return {
    canvas,
    resize(width, height, titleWidth, titleHeight) {
      const scale = Math.min(devicePixelRatio, 1.5, nativeWidth / width, nativeHeight / height);
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const aspect = (width / height) / (nativeWidth / nativeHeight);
      gl.uniform2f(crop, Math.min(1, aspect), Math.min(1, 1/aspect));
      const fitWidth = Math.min(titleWidth, titleHeight * titleAspect);
      gl.uniform2f(titleScale, width / fitWidth, height * titleAspect / fitWidth);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw(frame) {
      poseFolds(frame);
      poseLetters(frame);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      textures.forEach(texture => gl.deleteTexture(texture));
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function createCanvasPlayer(atlas: HTMLImageElement, film: HTMLImageElement, grid: Grid, transparent: boolean) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: transparent });
  if (!ctx) return null;
  const { cellWidth: w, cellHeight: h } = scene;
  const { columns, rows, across } = grid;
  const instants = Math.ceil(scene.frames / across);
  const source = document.createElement("canvas");
  source.width = film.width;
  source.height = film.height;
  const reader = source.getContext("2d")!;
  reader.drawImage(film, 0, 0);
  const pixels = reader.getImageData(0, 0, film.width, film.height).data;
  source.width = source.height = 0;
  canvas.width = columns * w;
  canvas.height = rows * h;
  if (!transparent) {
    ctx.fillStyle = "#08090c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const previous = new Uint16Array(columns * rows);
  return {
    canvas,
    draw(frame: number) {
      const x = Math.floor(frame / instants) * columns;
      const y = frame % instants;
      for (let row = 0; row < rows; row++) {
        let i = ((y + row * instants) * film.width + x) * 4;
        for (let col = 0; col < columns; col++, i += 4) {
          const glyph = pixels[i], ink = pixels[i + 1];
          const value = glyph ? glyph + (ink << 8) : 0;
          const index = row * columns + col;
          if (previous[index] === value) continue;
          previous[index] = value;
          if (transparent && !glyph) {
            ctx.clearRect(col * w, row * h, w, h);
            continue;
          }
          ctx.drawImage(atlas, glyph * w, ink * h, w, h, col * w, row * h, w, h);
        }
      }
    },
    dispose() { canvas.width = canvas.height = 0; },
  };
}
