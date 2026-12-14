import { DoubleSide, ShaderChunk, type Mesh, type MeshStandardMaterial, type Texture } from 'three';
import { addMaterialPatch } from './material-patches.ts';

export type FurMaps = { flow: Texture; strand: Texture; coat: Texture; phase: Texture };
type Coat = { sheen: number };

const varyings = /* glsl */`
varying vec2 furUv;
varying vec2 furPhase;
varying vec3 furRest;
varying float furLength;
varying float furStrandMean;
varying float furSurface;
`;

// Reconstruct the rest/posed surface Jacobian. Flow is a rest-object-space vector,
// never a UV vector. Stable strand coordinates come from the matching offline solve.
const surface = /* glsl */`
vec3 furRx = dFdx(furRest), furRy = dFdy(furRest);
vec3 furPx = dFdx(-vViewPosition), furPy = dFdy(-vViewPosition);
vec2 furUx = dFdx(furUv), furUy = dFdy(furUv);
// Average at least an 8×8 source footprint: encoded rest-flow quantization
// must not turn a smoothly groomed coat into contour-map phase ripples.
float furFlowLod = max(3.0, log2(max(max(length(furUx), length(furUy)) * 1024.0, 1e-8)));
vec3 furFlow = textureLod(furFlowMap, furUv, furFlowLod).rgb * 2.0 - 1.0;
float furXX = dot(furRx, furRx), furXY = dot(furRx, furRy), furYY = dot(furRy, furRy);
float furDet = max(furXX * furYY - furXY * furXY, 1e-24);
vec2 furAB = vec2(furYY * dot(furRx, furFlow) - furXY * dot(furRy, furFlow),
  furXX * dot(furRy, furFlow) - furXY * dot(furRx, furFlow)) / furDet;
vec3 furRestT = furRx * furAB.x + furRy * furAB.y;
vec3 furPosedT = furPx * furAB.x + furPy * furAB.y;
vec3 furTangent = furSafeNormalize(furPosedT - nonPerturbedNormal * dot(furPosedT, nonPerturbedNormal));
vec3 furAcross = furSafeNormalize(cross(nonPerturbedNormal, furTangent));
float furValid = step(1e-8, length(furRestT));
// Continuous physical phase is baked from this resident's actual rest-flow map.
float furLong = smoothstep(0.003, 0.035, furLength);
vec2 furPeriod = vec2(0.036, mix(0.035, 0.075, furLong));
vec2 furTileUv = furPhase / furPeriod;
vec3 furView = normalize(vViewPosition);
// A small bounded along-shaft shear gives long hair depth without relocating roots.
furTileUv.y += dot(furView, furTangent) * furLength * 0.20;
vec2 furGradX = dFdx(furTileUv), furGradY = dFdy(furTileUv);
vec2 furActualX = furGradX, furActualY = furGradY;
float furFootprint = max(length(furGradX), length(furGradY));
float furResolved = 1.0 - smoothstep(0.018, 0.12, furFootprint);
float furMask = (1.0 - step(0.5, furSurface)) * smoothstep(0.0, 0.002, furLength) * furValid;
float furLengthContrast = mix(0.55, 1.0, furLong);
float furDetail = furMask * furResolved * furLengthContrast;
vec3 furBundle = textureGrad(furStrandMap, furTileUv, furGradX, furGradY).rgb;
float furStrand = furBundle.r;
float cluster = (furBundle.g - 0.54) * furDetail;
roughnessFactor = mix(roughnessFactor, clamp(furBundle.b, 0.56, 0.94), 0.45 * furDetail);
float furRelief = (furStrand - furStrandMean) * furDetail;
// Differentiate the same filtered red sample along authored tile +V. Solve the
// local screen→tile Jacobian instead of mistaking screen Y for hair direction.
// A taper losing coverage toward +V is a warm tip; gaining coverage is a root.
float furSampleDx = dFdx(furStrand), furSampleDy = dFdy(furStrand);
float furTileDet = furActualX.x * furActualY.y - furActualX.y * furActualY.x;
float furTileSafeDet = (furTileDet < 0.0 ? -1.0 : 1.0) * max(abs(furTileDet), 1e-12);
float furAlongSlope = (furActualX.x * furSampleDy - furActualY.x * furSampleDx) / furTileSafeDet;
float furTaper = clamp(-furAlongSlope * 0.0015 / furPeriod.y, -1.0, 1.0)
  * smoothstep(1e-12, 1e-10, abs(furTileDet)) * furDetail;
// A restrained symmetric normal variation preserves the mean coat pigment.
normal = normalize(normal + furAcross * (furRelief * mix(0.23, 0.38, furLong) + cluster * 0.18));
`;

const direct = /* glsl */`
// IncidentLight.direction and the transported tangent both live in view space.
vec3 furHalf = furSafeNormalize(directLight.direction + geometryViewDir);
float furSinTH = sqrt(max(0.0, 1.0 - pow2(dot(furTangent, furHalf))));
float furLobe = pow(furSinTH, 36.0) * saturate(dot(nonPerturbedNormal, directLight.direction));
reflectedLight.directSpecular += directLight.color * vec3(1.0, 0.96, 0.90)
  * furSheen * furMask * furLobe * (0.045 + 0.025 * furLong) * clamp(1.0 + 1.5 * furRelief, 0.5, 1.5);
`;

/** Extend the existing finish without extra topology, draws, or a new material system.
 * Three vertex reads: smooth coat length, cached 1×1 strand mean, integrated phase.
 * Two fragment reads: flow and the resolved repeating strand tile.
 */
export function applyStrandFur(mesh: Mesh, material: MeshStandardMaterial, maps: FurMaps, coat: Coat): void {
  const batched = mesh.geometry.hasAttribute('_surface');
  addMaterialPatch(material, {
    key: `strand-fur-v8-${batched ? 'batched' : 'fur'}`,
    apply(shader) {
      shader.uniforms.furFlowMap = { value: maps.flow };
      shader.uniforms.furStrandMap = { value: maps.strand };
      shader.uniforms.furCoatMap = { value: maps.coat };
      shader.uniforms.furSheen = { value: coat.sheen };
      shader.uniforms.furPhaseMap = { value: maps.phase };
      // Existing Pixel/coat hooks may already declare the batched attribute.
      const attribute = batched && !/attribute\s+float\s+_surface\s*;/.test(shader.vertexShader)
        ? 'attribute float _surface;\n' : '';
      shader.vertexShader = attribute + varyings + 'uniform sampler2D furPhaseMap; uniform sampler2D furCoatMap; uniform sampler2D furStrandMap;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          furRest = position;
          ivec2 furPhaseSize = textureSize(furPhaseMap, 0);
          furPhase = texelFetch(furPhaseMap, ivec2(gl_VertexID % furPhaseSize.x, gl_VertexID / furPhaseSize.x), 0).rg;
          furUv = uv;
          furLength = texture2D(furCoatMap, uv).a * 0.035;
          // Full 256² mip chain: LOD 8 is its 1×1 linear-red coverage mean.
          // Smaller replacement tiles clamp to their final level automatically.
          furStrandMean = textureLod(furStrandMap, vec2(0.5), 8.0).r;
          furSurface = ${batched ? '_surface' : '0.0'};`);
      const lights = ShaderChunk.lights_fragment_begin.replaceAll(
        'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
        `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n{${direct}}`,
      );
      shader.fragmentShader = varyings + /* glsl */`
        uniform sampler2D furFlowMap;
        uniform sampler2D furStrandMap;
        uniform float furSheen;
        vec3 furSafeNormalize(vec3 value) { return value / max(length(value), 1e-12); }
      ` + shader.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${surface}`)
        .replace('#include <lights_fragment_begin>', lights)
        .replace('#include <opaque_fragment>', /* glsl */`
          // Zero-centered contrast: light tips and dark roots keep the atlas mean.
          outgoingLight += totalDiffuse * furRelief * vec3(0.44, 0.41, 0.38);
          outgoingLight += totalDiffuse * cluster * vec3(0.16, 0.14, 0.11);
          // The signed periodic coverage derivative has zero mean before the small
          // symmetric bound: restrained warm tips and dark roots preserve pigment.
          outgoingLight += totalDiffuse * furTaper * vec3(0.065, 0.050, 0.032);
          float furGrazing = 1.0 - saturate(dot(nonPerturbedNormal, furView));
          float furFlowFacing = 1.0 - abs(dot(furTangent, furView));
          outgoingLight += totalDiffuse * furSheen * furMask * pow2(furGrazing)
            * furFlowFacing * 0.035;
          #include <opaque_fragment>
        `);
    },
  });
}

/** Preserve the low-tier two-iris sampler. Optical falloff and catchlights
 * follow the posed globe normal, including during changes of gaze. */
export function applyLuxeFinish(mesh: Mesh, material: MeshStandardMaterial, id: string) {
  // The recessed socket lining is the reverse of the orbital shell. The
  // opaque pass can show its underside without an extra draw at grazing angles.
  if (material.name === 'cat_fur') material.side = DoubleSide;
  if (material.name === 'cat_eye' && mesh.geometry.userData.luxe) {
    material.roughness = .24;
    addMaterialPatch(material, {
      key: 'luxe-iris',
      apply(shader) {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec2 iris = vMapUv - 0.5;
            float irisEdge = smoothstep(0.15, 0.32, length(iris * vec2(1.10,1.50)));
            float pupil = 1.0 - smoothstep(0.87, 1.03, length(iris * vec2(14.8, 4.1)));
            float lidShade = smoothstep(-0.03, 0.23, iris.y);
            diffuseColor.rgb *= (1.0 - 0.94 * irisEdge) * (1.0 - 0.43 * lidShade);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.003,0.002,0.004), pupil);`)
          .replace('#include <opaque_fragment>', `
            vec3 irisReflection = reflect(-normalize(vViewPosition), normal);
            vec2 windowEdge = abs(irisReflection.xy - vec2(-0.29,0.31));
            float glint = 1.0 - smoothstep(0.4,1.12,length(windowEdge*vec2(5.4,4.6)));
            glint += 0.50 * (1.0 - smoothstep(0.025,0.097,length(irisReflection.xy-vec2(-0.05,0.41))));
            float meniscus = smoothstep(0.44,0.77,-irisReflection.y) * (1.0 - irisEdge);
            outgoingLight -= totalSpecular * (0.45 + 0.48 * pupil);
            outgoingLight += vec3(0.93,0.97,1.0) * glint * smoothstep(0.0,0.45,irisReflection.z)
              * min(1.40, 0.73 + length(totalDiffuse) * 1.7);
            outgoingLight += vec3(0.07,0.095,0.11) * meniscus;
            if (vMapUv.x < 0.0) outgoingLight = vec3(0.004,0.002,0.003);
            #include <opaque_fragment>`);
      },
    });
  }
  if (material.name === 'cat_cornea') material.opacity = .085;
  if (material.name === 'cat_whisker' && id !== 'pixel') material.color.setRGB(.381,.364,.319);
  if (material.name === 'cat_nose_leather' && id === 'mochi') material.vertexColors = false;
}
