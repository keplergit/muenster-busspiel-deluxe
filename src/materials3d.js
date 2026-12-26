/**
 * Small additions to the materials of three.js: leaves, meadow patches, holes while something fades, and snow.
 * A material can carry several of them; its shader is named after them, so equal ones are only compiled once.
 */
const patches = new WeakMap();
export const patchesOf = (material) => patches.get(material) || [];

/** Each patch: { name, apply(shader) } */
export function patch(material, ...more) {
  const all = [...patchesOf(material), ...more];
  patches.set(material, all);
  material.onBeforeCompile = (shader) => { for (const p of all) p.apply(shader); };
  material.customProgramCacheKey = () => all.map((p) => p.name).join('+');
  return material;
}

const after = (code, chunk, more) => code.replace(chunk, `${chunk}\n${more}`);

/** 0 = no snow, 1 = everything is white, a little more while it is snowing hard. One value for the whole 3D world. */
export const snow = { value: 0 };

const SNOW_COLOUR = 'vec3(0.89, 0.93, 1.0)';
/** How the snow lies on different things. `up` = 1 where a surface looks at the sky, `n` = soft noise from -1 to 1. */
const COVER = {
  // Walls stay free, roofs, sills and hedges get a white top
  top: (lo, hi) => `float s = smoothstep(${lo.toFixed(2)}, ${hi.toFixed(2)}, up + n * 0.1);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOUR}, s * 0.95 * white);`,
  // Leaves are covered with hoarfrost, the trunk is not
  tree: () => `if (vColor.g > vColor.r * 1.15) {
      vec3 q = snowP * 7.0 + 1.4 * sin(snowP.yzx * 5.0);
      float twig = frost(q) + frost(q * 2.3 + 5.0) - 1.0; // frozen twigs instead of leaves
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.67, 0.79) * (1.0 + twig * 0.26), 0.94 * white);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOUR}, smoothstep(-0.3, 0.45, up + n * 0.3 + twig * 0.4) * 0.95 * white);
    }`,
  // Paths are swept: a thin film everywhere, a little more here and there
  path: () => `float s = (0.5 + 0.4 * smoothstep(-0.5, 0.6, n)) * smoothstep(0.5, 0.8, up);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOUR}, s * white);`,
  // Wheels keep two strips of each lane free, the middle line stays visible, the rest is trodden
  road: () => `if (vColor.r < 0.9) {
      float lat = abs(snowUv.x * 4.0);
      float wheel = min(abs(lat - 1.75), abs(lat - 3.8));
      float s = smoothstep(0.24, 0.62, wheel + n * 0.13) * smoothstep(0.2, 0.55, lat + n * 0.06);
      s = clamp(max(s * 0.9, 0.1 + (snow - 1.0) * 1.1 + n * 0.05), 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.92), s * white);
    }`
};

export function snowOn(kind, ...options) {
  return {
    name: `snow-${kind}${options.join('-')}`,
    apply(shader) {
      shader.uniforms.snow = snow;
      shader.vertexShader = after(after(shader.vertexShader, '#include <common>', 'varying vec3 snowN, snowP; varying vec2 snowUv;'),
        '#include <begin_vertex>', 'snowN = mat3(modelMatrix) * normal; snowP = position; snowUv = uv;');
      shader.fragmentShader = after(after(shader.fragmentShader, '#include <common>', `
        uniform float snow; varying vec3 snowN, snowP; varying vec2 snowUv;
        float drift(vec3 p){ return sin(p.x * 1.3 + 1.7 * sin(p.z * 0.9)) * sin(p.z * 1.1 + 1.5 * sin(p.x * 0.7 + p.y)) * 0.65
          + sin(p.x * 4.7 + sin(p.z * 3.9) * 1.6) * sin(p.z * 5.3 + p.y * 3.0) * 0.35; }
        float frost(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.55); }`),
      '#include <color_fragment>', `if (snow > 0.0) {
          float white = min(snow, 1.0);
          float up = normalize(snowN).y;
          float n = drift(snowP);
          ${COVER[kind](...options)}
        }`);
    }
  };
}

/** Dapples the smooth tree crowns: every few centimetres a slightly lighter or darker leaf. */
export const leaves = (amount) => ({
  name: 'leaves',
  apply(shader) {
    shader.uniforms.leaves = amount;
    shader.vertexShader = after(after(shader.vertexShader, '#include <common>', 'varying vec3 leafAt;'), '#include <begin_vertex>', 'leafAt = position;');
    shader.fragmentShader = after(after(shader.fragmentShader, '#include <common>', `varying vec3 leafAt; uniform vec2 leaves;
        float leaf(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.55); }`),
    '#include <color_fragment>', `if (vColor.g > vColor.r * 1.15) { // green only, not the trunk
          vec3 q = leafAt * leaves.y + sin(leafAt.yzx * leaves.y * 0.9);
          diffuseColor.rgb *= 1.0 + leaves.x * (leaf(q) + leaf(q * 2.1 + 7.0) - 1.0);
        }`);
  }
});

/** Big soft patches of light and dark, so that a repeated lawn does not look like wallpaper. */
export const meadow = (amount) => ({
  name: 'meadow',
  apply(shader) {
    shader.uniforms.patches = amount;
    shader.vertexShader = after(after(shader.vertexShader, '#include <common>', 'varying vec2 lawn;'), '#include <begin_vertex>', 'lawn = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = after(after(shader.fragmentShader, '#include <common>', 'varying vec2 lawn; uniform float patches;'),
      '#include <map_fragment>', `float w = sin(lawn.x * 0.117 + 2.0 * sin(lawn.y * 0.071)) * sin(lawn.y * 0.133 + 1.7 * sin(lawn.x * 0.053));
        w += 0.6 * sin(lawn.x * 0.41 + sin(lawn.y * 0.37) * 2.1) * sin(lawn.y * 0.47);
        diffuseColor.rgb *= 1.0 + patches * 0.5 * w * vec3(1.15, 1.0, 0.8);`);
  }
});

const holes = (cut) => ({
  name: 'cut',
  apply(shader) {
    shader.uniforms.cut = cut;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform float cut;
        float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
        float bayer8(vec2 a){ return ((bayer2(a * 0.25) * 0.25 + bayer2(a * 0.5)) * 0.25 + bayer2(a)); }
        void main() {
          if (bayer8(gl_FragCoord.xy) + 0.004 < cut) discard;`);
  }
});
/** The material once more, but with a pattern of holes: `cut` 0 = solid, 1 = gone. Only used while something fades. */
export const fading = (material, cut) => patch(material.clone(), ...patchesOf(material), holes(cut));
