import { BackSide, Box3, Color, Float32BufferAttribute, LessEqualDepth, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { DaylightState } from './daylight.ts';
import { addMaterialPatch } from './shaders/material-patches.ts';
import { INCANDESCENT_RGB, pendantEmissionScale } from './pendant-light.ts';

const OUTGOING = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
const SKY_FRAGMENT = `
uniform vec3 cafeSkyTop; uniform vec3 cafeSkyHorizon; uniform vec3 cafeSunDirection; uniform vec3 cafeMoonDirection;
uniform float cafeCloudCover; uniform float cafeCloudPhase; uniform float cafeDaylight;
uniform float cafeSunVisible; uniform float cafeMoonVisible; uniform float cafeSkyActive;
varying vec3 vCafeSkyDirection;
float cafeSkyHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float cafeSkyNoise( vec3 p ) {
  vec3 cell = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( cafeSkyHash( cell ), cafeSkyHash( cell + vec3( 1, 0, 0 ) ), f.x ),
                   mix( cafeSkyHash( cell + vec3( 0, 1, 0 ) ), cafeSkyHash( cell + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( cafeSkyHash( cell + vec3( 0, 0, 1 ) ), cafeSkyHash( cell + vec3( 1, 0, 1 ) ), f.x ),
                   mix( cafeSkyHash( cell + vec3( 0, 1, 1 ) ), cafeSkyHash( cell + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
vec3 cafeRenderedSky() {
  vec3 ray = normalize( vCafeSkyDirection );
  // A continuous 3D direction field has no cube-face seams or camera parallax.
  vec3 p = ray * vec3( 4.5, 7.0, 4.5 ) + vec3( cafeCloudPhase, 0.0, cafeCloudPhase * 0.19 );
  float noise = 0.65 * cafeSkyNoise( p ) + 0.35 * cafeSkyNoise( p * 2.03 );
  float edge = mix( 1.05, 0.08, cafeCloudCover );
  float cloud = smoothstep( edge - 0.13, edge + 0.13, noise );
  vec3 sky = mix( cafeSkyHorizon, cafeSkyTop, smoothstep( -0.04, 0.65, ray.y ) );
  vec3 cloudColor = mix( cafeSkyHorizon * 0.64, cafeSkyHorizon * 1.04, noise );
  sky = mix( sky, cloudColor, cloud * 0.92 );
  float sunDot = dot( ray, cafeSunDirection ), moonDot = dot( ray, cafeMoonDirection );
  float sun = smoothstep( 0.99982, 0.99994, sunDot ) * cafeSunVisible;
  float moon = smoothstep( 0.99978, 0.99991, moonDot ) * cafeMoonVisible;
  vec3 sunColor = mix( vec3( 1.7, 0.43, 0.12 ), vec3( 2.3, 2.1, 1.5 ), smoothstep( 0.0, 0.45, cafeSunDirection.y ) );
  float transmission = 1.0 - cloud * 0.94;
  sky += ( sunColor * sun + sunColor * pow( max( sunDot, 0.0 ), 180.0 ) * cafeSunVisible * 0.12 ) * transmission;
  float crater = 0.8 + 0.2 * cafeSkyNoise( ray * 950.0 );
  sky += ( vec3( 0.63, 0.75, 1.0 ) * moon * crater + vec3( 0.07, 0.10, 0.18 ) * pow( max( moonDot, 0.0 ), 300.0 ) * cafeMoonVisible ) * transmission;
  vec3 starUv = ray * 350.0, starCell = floor( starUv );
  float star = step( 0.9995, cafeSkyHash( starCell ) ) * ( 1.0 - smoothstep( 0.04, 0.15, length( fract( starUv ) - 0.5 ) ) );
  sky += vec3( 0.34, 0.43, 0.62 ) * star * ( 1.0 - cafeDaylight ) * transmission;
  return sky;
}
`;

/** Decode the original sky group's quantized, transformed box into cube corners.
 * Other groups retain their positions, indices, attributes and material bindings.
 */
function skyCube(mesh: Mesh) {
  const geometry = mesh.geometry, materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const position = geometry.getAttribute('position'), index = geometry.index, count = index?.count ?? position.count;
  const groups = Array.isArray(mesh.material) ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
  const ranges = groups.filter(group => materials[group.materialIndex ?? 0]?.name === 'sky');
  const bounds = new Box3(), point = new Vector3();
  mesh.updateWorldMatrix(true, false);
  for (const range of ranges) for (let i = range.start; i < Math.min(count, range.start + range.count); i++) {
    point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld); bounds.expandByPoint(point);
  }
  const center = bounds.getCenter(new Vector3()), half = bounds.getSize(new Vector3()).multiplyScalar(.5);
  if (bounds.isEmpty() || Math.min(half.x, half.y, half.z) < 1e-7) throw new Error('The authored café sky must retain its six box faces.');
  const corners = new Float32Array(position.count * 3), copy = geometry.clone();
  for (const range of ranges) for (let i = range.start; i < Math.min(count, range.start + range.count); i++) {
    const vertex = index ? index.getX(i) : i;
    point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld).sub(center).divide(half);
    corners[vertex * 3] = point.x; corners[vertex * 3 + 1] = point.y; corners[vertex * 3 + 2] = point.z;
  }
  copy.setAttribute('cafeSkyDirection', new Float32BufferAttribute(corners, 3));
  const original = { geometry, frustumCulled: mesh.frustumCulled, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow,
    beforeShadow: mesh.onBeforeShadow, afterShadow: mesh.onAfterShadow };
  mesh.geometry = copy; mesh.frustumCulled = false;
  if (materials.every(material => material.name === 'sky')) { mesh.castShadow = false; mesh.receiveShadow = false; }
  else {
    // A merged object can still cast its other groups. Suppress only the sky
    // group's depth/color writes in both depth and point-distance shadow passes.
    let suppressed = false, depthWrite = true, colorWrite = true;
    mesh.onBeforeShadow = function (renderer, object, camera, shadowCamera, geometry, material, group) {
      original.beforeShadow.call(this, renderer, object, camera, shadowCamera, geometry, material, group);
      // Three's declaration calls this a scene Group; the renderer passes a
      // BufferGeometry draw group here (including its materialIndex).
      const drawGroup = group as unknown as { materialIndex?: number } | null;
      if (drawGroup && materials[drawGroup.materialIndex ?? 0]?.name === 'sky') {
        suppressed = true; depthWrite = material.depthWrite; colorWrite = material.colorWrite; material.depthWrite = false; material.colorWrite = false;
      }
    };
    mesh.onAfterShadow = function (renderer, object, camera, shadowCamera, geometry, material, group) {
      if (suppressed) { material.depthWrite = depthWrite; material.colorWrite = colorWrite; suppressed = false; }
      original.afterShadow.call(this, renderer, object, camera, shadowCamera, geometry, material, group);
    };
  }
  return () => {
    mesh.geometry = original.geometry; mesh.frustumCulled = original.frustumCulled;
    mesh.castShadow = original.castShadow; mesh.receiveShadow = original.receiveShadow;
    mesh.onBeforeShadow = original.beforeShadow; mesh.onAfterShadow = original.afterShadow; copy.dispose();
  };
}

/** Bind after the room materials are finalized. Ultra obtains diffuse and glossy light directly from its solve. */
export function bindCafeSky(room: Object3D, { baked = true }: { baked?: boolean } = {}) {
  const skyTop = { value: new Vector3() }, skyHorizon = { value: new Vector3() };
  const sun = { value: new Vector3() }, moon = { value: new Vector3() };
  const cloud = { value: 0 }, phase = { value: 0 }, daylight = { value: 1 };
  const sunVisible = { value: 1 }, moonVisible = { value: 0 }, active = { value: 1 };
  const tint = { value: new Vector3(1, 1, 1) }, practical = { value: 0 }, night = { value: 0 };
  const lampColor = { value: new Vector3(...INCANDESCENT_RGB) }, incandescent = new Color(...INCANDESCENT_RGB);
  const seen = new Set<MeshStandardMaterial>(), lamps = new Map<MeshStandardMaterial, { intensity: number; color: Color }>();
  const restoreCubes: (() => void)[] = [], cubeMeshes = new Set<Mesh>();
  const skyMaterials = new Map<MeshStandardMaterial, { side: MeshStandardMaterial['side']; depthWrite: boolean; depthTest: boolean; depthFunc: MeshStandardMaterial['depthFunc']; fog: boolean; giSky: unknown }>();
  let disposed = false;
  const attach = (root: Object3D, subject: boolean): void => { root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    if (!cubeMeshes.has(node) && (Array.isArray(node.material) ? node.material : [node.material]).some(material => material.name === 'sky')) {
      restoreCubes.push(skyCube(node)); cubeMeshes.add(node);
    }
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof MeshStandardMaterial) || seen.has(material)) continue;
      seen.add(material);
      if (material.name === 'light') lamps.set(material, { intensity: material.emissiveIntensity, color: material.emissive.clone() });
      if (material.name === 'sky') {
        skyMaterials.set(material, { side: material.side, depthWrite: material.depthWrite, depthTest: material.depthTest, depthFunc: material.depthFunc, fog: material.fog, giSky: material.userData.giSky });
        material.side = BackSide; material.depthWrite = false; material.depthTest = true; material.depthFunc = LessEqualDepth; material.fog = false;
        material.userData.giSky = true;
        addMaterialPatch(material, { key: 'cafe-clock-sky-cube-v2', apply(shader) {
          Object.assign(shader.uniforms, { cafeSkyTop: skyTop, cafeSkyHorizon: skyHorizon,
            cafeSunDirection: sun, cafeMoonDirection: moon, cafeCloudCover: cloud, cafeCloudPhase: phase,
            cafeDaylight: daylight, cafeSunVisible: sunVisible, cafeMoonVisible: moonVisible, cafeSkyActive: active });
          shader.vertexShader = `attribute vec3 cafeSkyDirection; varying vec3 vCafeSkyDirection; uniform float cafeSkyActive;\n${shader.vertexShader}`
            .replace('#include <project_vertex>', `#include <project_vertex>
vCafeSkyDirection = cafeSkyDirection;
if ( cafeSkyActive > 0.5 ) {
  mvPosition = vec4( mat3( viewMatrix ) * cafeSkyDirection, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  gl_Position.z = gl_Position.w;
}`);
          if (!shader.fragmentShader.includes(OUTGOING)) throw new Error('The pinned café sky shader has changed.');
          shader.fragmentShader = SKY_FRAGMENT + shader.fragmentShader.replace(OUTGOING,
            `${OUTGOING}\nif ( cafeSkyActive > 0.5 ) outgoingLight = cafeRenderedSky();`);
        } });
        continue;
      }
      if (!baked) continue;
      const diffuse = !subject && node.geometry.userData.bakedDaylight === true;
      addMaterialPatch(material, { key: `cafe-clock-room-${Number(diffuse)}`, apply(shader) {
        Object.assign(shader.uniforms, { cafeBakeTint: tint, cafePractical: practical, cafeNight: night, cafeLampColor: lampColor, cafeClockActive: active });
        shader.vertexShader = `varying vec3 vCafeClockWorld;\n${shader.vertexShader}`
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCafeClockWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        shader.fragmentShader = `uniform vec3 cafeBakeTint; uniform vec3 cafeLampColor; uniform float cafePractical; uniform float cafeNight; uniform float cafeClockActive; varying vec3 vCafeClockWorld;\n${shader.fragmentShader}`
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if ( cafeClockActive > 0.5 ) {
  reflectedLight.indirectSpecular *= cafeBakeTint;
  ${diffuse ? 'reflectedLight.indirectDiffuse *= cafeBakeTint;' : ''}
  // Shared soft bounce from the three actual pendant positions. The
  // spatial gate includes the entry door but excludes the outdoor foliage.
  if ( ( vCafeClockWorld.z > -4.94 || ( vCafeClockWorld.x < -0.15 && vCafeClockWorld.z > -6.58 ) ) && abs( vCafeClockWorld.x ) < 5.05 && vCafeClockWorld.z < 3.12 && vCafeClockWorld.y > -0.1 && vCafeClockWorld.y < 3.4 ) {
    vec3 d0 = vCafeClockWorld - vec3( -2.0, 2.5, -0.6 );
    vec3 d1 = vCafeClockWorld - vec3( 0.5, 2.5, -2.78 );
    vec3 d2 = vCafeClockWorld - vec3( -3.5, 2.5, -3.95 );
    float warm = 0.035 + 0.48 / ( 1.0 + 0.35 * dot( d0, d0 ) ) + 0.48 / ( 1.0 + 0.35 * dot( d1, d1 ) ) + 0.36 / ( 1.0 + 0.35 * dot( d2, d2 ) );
    vec3 practicalLight = vec3( 1.0, 0.56, 0.24 ) * warm;
    // Low tiers approximate the same pendant transport: broad room-surface
    // bounce plus receiver-facing overhead pools. Existing AO runs afterward.
    if ( cafeNight > 0.0 ) {
      vec3 receiver = inverseTransformDirection( normal, viewMatrix );
      float pools = max( 0.0, dot( receiver, -normalize( d0 ) ) ) / ( 1.0 + 0.35 * dot( d0, d0 ) )
                + max( 0.0, dot( receiver, -normalize( d1 ) ) ) / ( 1.0 + 0.35 * dot( d1, d1 ) )
                + 0.75 * max( 0.0, dot( receiver, -normalize( d2 ) ) ) / ( 1.0 + 0.35 * dot( d2, d2 ) );
      float scattered = 0.12 + warm * 0.65;
      practicalLight = mix( practicalLight, cafeLampColor * ( scattered + 0.75 * pools ), cafeNight );
      practicalLight += cafeNight * vec3( 1.0, 0.84, 0.68 ) * 0.065;
    }
    reflectedLight.indirectDiffuse += diffuseColor.rgb * practicalLight * cafePractical;
  }
}`);
      } });
    }
  }); };
  attach(room, false);
  return { indoors(value:boolean){active.value=Number(value);}, attachSubject(root: Object3D): void { if (!disposed) attach(root, true); }, update(state: DaylightState): void {
    if (disposed) return;
    skyTop.value.fromArray(state.skyTop); skyHorizon.value.fromArray(state.skyHorizon);
    sun.value.fromArray(state.sunDirection); moon.value.fromArray(state.moonDirection);
    cloud.value = state.cloudCover; phase.value = state.cloudPhase; daylight.value = state.daylight;
    sunVisible.value = state.sunVisibility; moonVisible.value = state.moonVisibility;
    tint.value.fromArray(state.bakeTint); practical.value = state.practicalStrength;
    night.value = 1 - state.daylight;
    for (const [lamp, original] of lamps) {
      lamp.emissiveIntensity = original.intensity * pendantEmissionScale(state.practicalStrength, night.value);
      lamp.emissive.copy(original.color).lerp(incandescent, night.value);
    }
  }, dispose(): void {
    if (disposed) return; disposed = true; active.value = 0;
    for (const [lamp, original] of lamps) { lamp.emissiveIntensity = original.intensity; lamp.emissive.copy(original.color); }
    for (const restore of restoreCubes) restore();
    for (const [material, original] of skyMaterials) {
      Object.assign(material, { side: original.side, depthWrite: original.depthWrite, depthTest: original.depthTest, depthFunc: original.depthFunc, fog: original.fog });
      if (original.giSky === undefined) delete material.userData.giSky; else material.userData.giSky = original.giSky;
      material.needsUpdate = true;
    }
    seen.clear(); lamps.clear(); cubeMeshes.clear(); skyMaterials.clear(); restoreCubes.length = 0;
  } };
}
