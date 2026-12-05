import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, ShaderChunk, ShaderLib, Texture, type WebGLRenderer } from 'three';
import { applyStrandFur } from '../../src/render/shaders/resident-fur.ts';

const coat = { sheen: .4 };
const maps = () => ({ flow: new Texture(), strand: new Texture(), coat: new Texture(), phase: new Texture() });
function compile(batched: boolean, original?: (material: MeshStandardMaterial) => void, phase = new Texture()) {
  const geometry = new BufferGeometry();
  if (batched) geometry.setAttribute('_surface', new BufferAttribute(new Float32Array([0, 1]), 1));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([.6, .6, .8, .6, .6, .8]), 2));
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, .1, 0, 0, 0, .1, 0]), 3));
  geometry.setIndex([0, 1, 2]);
  const material = new MeshStandardMaterial();
  original?.(material);
  applyStrandFur(new Mesh(geometry, material), material, { ...maps(), phase }, coat);
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader as Parameters<MeshStandardMaterial['onBeforeCompile']>[0], {} as WebGLRenderer);
  return { material, shader, geometry };
}

describe('resident strand fur', () => {
  it('keeps prior material hooks and their program cache identity', () => {
    const { material, shader } = compile(true, material => {
      material.customProgramCacheKey = () => 'pixel-bombay-batched';
      material.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute float _surface;\n' + shader.vertexShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vec3(0.1);\n#include <opaque_fragment>');
      };
    });
    expect(material.customProgramCacheKey()).toBe(JSON.stringify(['pixel-bombay-batched', 'strand-fur-v8-batched']));
    expect(shader.fragmentShader).toContain('outgoingLight += vec3(0.1)');
    expect(shader.vertexShader.match(/attribute float _surface;/g)).toHaveLength(1);
    expect(shader.vertexShader).toContain('furSurface = _surface;');
  });

  it('uses the original coat alpha in the vertex stage and exactly two fragment samples', () => {
    const { shader } = compile(false);
    expect(shader.vertexShader).toContain('texture2D(furCoatMap, uv).a * 0.035');
    expect(shader.fragmentShader.match(/texture(?:2D|Grad|Lod)\(fur/g)).toHaveLength(2);
    expect(shader.fragmentShader).not.toContain('furCoatMap');
    expect(shader.vertexShader).toContain('furStrandMean = textureLod(furStrandMap, vec2(0.5), 8.0).r');
    expect(shader.vertexShader.match(/texture(?:2D|Lod)\(fur/g)).toHaveLength(2);
    expect(shader.vertexShader.match(/texelFetch\(furPhaseMap/g)).toHaveLength(1);
    expect(shader.fragmentShader).not.toContain('uniform float furStrandMean');
    expect(shader.fragmentShader).toContain('(furStrand - furStrandMean)');
    expect(shader.fragmentShader).toContain('furSurface)) * smoothstep');
    expect(shader.fragmentShader).toContain('furPx * furAB.x + furPy * furAB.y');
  });

  it('derives bounded root/tip tint from the one filtered strand sample', () => {
    const { shader } = compile(false);
    expect(shader.fragmentShader).toContain('furSampleDx = dFdx(furStrand)');
    expect(shader.fragmentShader).toContain('furActualX.x * furSampleDy - furActualY.x * furSampleDx');
    expect(shader.fragmentShader).toContain('clamp(-furAlongSlope * 0.0015 / furPeriod.y, -1.0, 1.0)');
    expect(shader.fragmentShader).toContain('abs(furTileDet)) * furDetail');
    expect(shader.fragmentShader.match(/texture(?:2D|Grad|Lod)\(fur/g)).toHaveLength(2);
  });

  it('fetches offline resident phase by original vertex index without touching geometry', () => {
    const { geometry, shader } = compile(false, undefined, new Texture());
    expect(shader.vertexShader).toContain('texelFetch(furPhaseMap, ivec2(gl_VertexID % furPhaseSize.x, gl_VertexID / furPhaseSize.x), 0).rg');
    expect(geometry.index!.count).toBe(3);
    expect(Object.keys(geometry.attributes)).toEqual(['uv', 'position']);
    expect(shader.fragmentShader.match(/texture(?:2D|Grad|Lod)\(fur/g)).toHaveLength(2);
  });

  it('accumulates fur using all existing shadowed direct light loops', () => {
    const { shader } = compile(false);
    const directCalls = ShaderChunk.lights_fragment_begin.match(/RE_Direct\( directLight/g)!;
    expect(directCalls.length).toBeGreaterThan(0);
    expect(shader.fragmentShader.match(/vec3 furHalf = furSafeNormalize\(directLight.direction/g)).toHaveLength(directCalls.length);
    expect(shader.fragmentShader).toContain('furResolved = 1.0 - smoothstep');
    expect(shader.fragmentShader).toContain('textureGrad(furStrandMap');
    expect(shader.fragmentShader).toContain('furTileUv = furPhase / furPeriod');
    expect(shader.fragmentShader).not.toContain('floor(');
    expect(shader.fragmentShader).not.toContain('fract(');
  });
});
