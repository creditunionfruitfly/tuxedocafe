import {
  CanvasTexture, EquirectangularReflectionMapping, SRGBColorSpace, Vector4,
  type MeshStandardMaterial, type Object3D,
} from 'three';
import layout from '../../data/downtown.json' with { type: 'json' };
import { addMaterialPatch } from './shaders/material-patches.ts';

// A tiny, skyline-shaped radiance probe. Three prefilters this equirectangular
// source once, without six additional street renders on a doorway transition.
export function streetProbe() {
  const image = document.createElement('canvas');
  image.width = 512; image.height = 256;
  const c = image.getContext('2d')!, sky = c.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#82ade2'); sky.addColorStop(1, '#fff9f0');
  c.fillStyle = sky; c.fillRect(0, 0, 512, 128);
  c.fillStyle = '#484644'; c.fillRect(0, 128, 512, 128);
  // Two open ends along X, two continuous rows of glazed shopfronts along Z.
  for (let x = 0; x < 512; x += 16) {
    const h = Math.round(Math.abs(Math.sin(Math.PI * (x + 8) / 256)) * (42 + x % 13));
    c.fillStyle = x % 3 ? '#6a5652' : '#857e70'; c.fillRect(x, 128 - h, 16, h);
    for (let y = 122; y > 132 - h; y -= 9) {
      c.fillStyle = y === 122 || (x + y) % 5 === 0 ? '#ffdaa1' : '#8d9dad';
      c.fillRect(x + 2, y, 5, 5); c.fillRect(x + 9, y, 5, 5);
    }
  }
  const texture = new CanvasTexture(image);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface StreetCar { node: Object3D; speed: number }
export function streetLighting(cars: readonly StreetCar[]) {
  const lamps = cars.map(({ node, speed }) => new Vector4(0, node.userData.headlightHeight,
    node.position.z, Math.sign(speed) * node.userData.headlightOffset));
  const nearest = layout.lamps.map(x => `abs(vStreetPoint.x - (${x.toFixed(2)}))`)
    .reduce((a, b) => `min(${a}, ${b})`);
  const uniforms = { streetNight: { value: 0 }, streetLamps: { value: lamps } };
  function bind(material: MeshStandardMaterial) {
    const automotive = material.name === 'enamel' || material.name === 'windscreen';
    addMaterialPatch(material, {
      key: 'linden-v3-' + lamps.length + '-' + (material.name === 'windows') + '-' + automotive,
      apply(shader) {
        Object.assign(shader.uniforms, uniforms);
        if (material.name === 'windows') {
          shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
#include <emissivemap_fragment>
#ifdef USE_COLOR
totalEmissiveRadiance *= vColor.rgb * vColor.rgb;
#endif
`);
        }
        if (automotive) {
          // A sky strip above the reflected roofline keeps curved paint and
          // tinted glass readable on Phone, where we skip the filtered probe.
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
float lampX = ${nearest};
vec3 toFixture = vec3(lampX, 3.58 - vStreetPoint.y, -7.16 - vStreetPoint.z);
float amber = 1.0 / (1.0 + .13 * dot(toFixture, toFixture));
outgoingLight += vec3(1.0, .52, .19) * streetNight * amber * (diffuseColor.rgb * .96 + .022);
float horizon = smoothstep(-0.04, 0.32, r.y);
float rim = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
outgoingLight += mix(vec3(.37, .56, .74), vec3(.065, .085, .13), streetNight)
               * (0.075 + 0.39 * rim * rim) * (0.16 + horizon);
#include <opaque_fragment>
`);
        }
        shader.vertexShader = `
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vStreetBake;
varying vec3 vStreetPoint;
` + shader.vertexShader.replace('#include <project_vertex>', `
#include <project_vertex>
vStreetBake = uv1;
vStreetPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;
`);
        shader.fragmentShader = `
varying vec2 vStreetBake;
varying vec3 vStreetPoint;
uniform float streetNight;
uniform vec4 streetLamps[${lamps.length}];
` + shader.fragmentShader.replace('#include <lights_fragment_end>', `
#include <lights_fragment_end>
// UV1 stores fixture irradiance and local accessibility, independent of the
// repeating albedo. Ease out the baked component as daylight takes over.
reflectedLight.indirectDiffuse *= vStreetBake.y;
if (streetNight > 0.0) {
  vec3 pool = vec3(1.10, 0.58, 0.23) * vStreetBake.x;
  if (vStreetPoint.z < -5.0 && vStreetPoint.z > -19.0 && vStreetPoint.y < 2.5) {
    for (int i = 0; i < ${lamps.length}; i++) {
      vec4 lamp = streetLamps[i];
      vec3 d = vStreetPoint - lamp.xyz;
      float along = d.x * sign(lamp.w);
      if (along > -1.0 && along < 11.0) {
        // Mirror the near beam across the centreline. The cones overlap
        // gradually with distance, with a low cutoff above the road.
        d.z = abs(d.z) - abs(lamp.w);
        float spread = 0.24 + 0.21 * max(along, 0.0);
        float cone = (1.0 - smoothstep(0.26, 1.0, abs(d.z) / spread))
                   * (1.0 - smoothstep(-0.08, 0.32, d.y + along * 0.042))
                   * smoothstep(0.0, 0.7, along) * (1.0 - smoothstep(4.0, 11.0, along));
        float spill = max(0.0, 1.0 - dot(d, d) * 0.052);
        pool += vec3(1.0, 0.81, 0.63) * (0.23 * spill * spill + 1.85 * cone)
              * (1.0 - smoothstep(25.0, 28.0, abs(lamp.x)));
      }
    }
  }
  reflectedLight.indirectDiffuse += diffuseColor.rgb * pool * streetNight;
}
`).replace('#include <fog_fragment>', `
#include <fog_fragment>
// Both traffic lanes wrap within the bridge shadow. Fade receivers as well
// as bodywork so the obscured end stays continuous through a wrap.
if (vStreetPoint.z < -7.6 && vStreetPoint.z > -16.0 && vStreetPoint.y < 3.2) {
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.008, 0.009, 0.014), smoothstep(25.7, 27.7, abs(vStreetPoint.x)));
}
`);
      },
    });
  }
  return {
    bind,
    update(night: number) {
      uniforms.streetNight.value = night;
      for (let i = 0; i < cars.length; i++) {
        const { node, speed } = cars[i]!;
        lamps[i]!.x = node.position.x + Math.sign(speed) * node.userData.halfLength;
      }
    },
  };
}
