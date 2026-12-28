import { ColorMatrixFilter, defaultFilterVert, Filter, GlProgram, UniformGroup } from 'pixi.js'

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputPixel;
uniform vec4 uInputClamp;
uniform float uSharpness;
uniform float uColorMatrix[20];

const vec3 luma = vec3(0.2126, 0.7152, 0.0722);

float sampleLuma(vec2 offset) {
    vec2 uv = clamp(vTextureCoord + offset, uInputClamp.xy, uInputClamp.zw);
    return dot(texture(uTexture, uv).rgb, luma);
}

void main() {
    vec4 color = texture(uTexture, vTextureCoord);
    vec3 rgb = color.rgb / max(color.a, 0.0001);
    if (uSharpness > 0.0 && color.a > 0.999) {
        vec2 stepUV = uInputPixel.zw;
        float n = sampleLuma(vec2(0.0, -stepUV.y));
        float s = sampleLuma(vec2(0.0, stepUV.y));
        float w = sampleLuma(vec2(-stepUV.x, 0.0));
        float e = sampleLuma(vec2(stepUV.x, 0.0));
        float center = dot(rgb, luma);
        float low = min(min(n, s), min(w, e));
        float high = max(max(n, s), max(w, e));
        float detail = center - (n + s + w + e) * 0.25;
        float edge = max(high, center) - min(low, center);
        float softEdge = 1.0 - smoothstep(0.11, 0.38, edge);
        float gain = uSharpness * softEdge;
        float delta = clamp(detail * gain, -0.045, 0.045);
        // Allow a little headroom in fine texture, tapering to the local range at strong edges.
        float margin = min(0.012, edge * 0.18) * softEdge;
        float darker = min(max(center - low, 0.0) + margin, min(rgb.r, min(rgb.g, rgb.b)));
        float lighter = min(max(high - center, 0.0) + margin, 1.0 - max(rgb.r, max(rgb.g, rgb.b)));
        rgb += clamp(delta, -darker, lighter);
    }
    vec3 graded = vec3(
        dot(rgb, vec3(uColorMatrix[0], uColorMatrix[1], uColorMatrix[2])) + uColorMatrix[4],
        dot(rgb, vec3(uColorMatrix[5], uColorMatrix[6], uColorMatrix[7])) + uColorMatrix[9],
        dot(rgb, vec3(uColorMatrix[10], uColorMatrix[11], uColorMatrix[12])) + uColorMatrix[14]
    );
    finalColor = vec4(graded * color.a, color.a);
}
`

export class SlopeFilter extends Filter {
  private readonly grade = new ColorMatrixFilter()
  private contrast = -1

  constructor() {
    super({
      glProgram: GlProgram.from({ name: 'slope-sharpening', vertex: defaultFilterVert, fragment,
        preferredVertexPrecision: 'highp', preferredFragmentPrecision: 'highp' }),
      antialias: 'off',
      resolution: 1,
      resources: {
        sharpenUniforms: new UniformGroup({
          uSharpness: { value: 0, type: 'f32' },
          uColorMatrix: { value: new Float32Array(20), type: 'f32', size: 20 },
        }),
      },
    })
  }

  update(contrast: number, sharpness: number) {
    const uniforms = this.resources.sharpenUniforms.uniforms
    this.enabled = contrast > 0 || sharpness > 0
    uniforms.uSharpness = sharpness
    if (contrast === this.contrast) return
    this.contrast = contrast
    this.grade.contrast(contrast, false)
    this.grade.saturate(contrast * .75, true)
    this.grade.brightness(1 - contrast * .12, true)
    uniforms.uColorMatrix.set(this.grade.matrix)
  }
}
