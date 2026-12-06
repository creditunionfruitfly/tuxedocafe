import { expect, it } from 'vitest';
import { BackSide, BoxGeometry, BufferAttribute, Group, LessEqualDepth, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, ShaderLib, Texture, Vector3, type WebGLRenderer } from 'three';
import { bindCafeSky } from '../../src/render/cafe-sky.ts';
import { sampleDaylight } from '../../src/render/daylight.ts';
import { bindCafeBake, type CafeBake } from '../../src/render/baked-lighting.ts';
import { applyResidentTextures } from '../../src/cats/surfaces.ts';
import { INCANDESCENT_RGB } from '../../src/render/pendant-light.ts';

const bake: CafeBake = { signature: 'a'.repeat(64), resolution: 2048, exposure: 2,
  probes: [{ position: [0, 1, 0], sh: Array.from({ length: 9 }, () => [1, 1, 1]) }], metadata: { colorSpace: 'linear', directIncluded: true, encoding: 'rgbm' } };
function room() {
  const root = new Group();
  const make = (name: string, baked = false) => {
    const material = new MeshStandardMaterial(); material.name = name;
    const geometry = new BoxGeometry(); geometry.userData.bakedDaylight = baked;
    geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
    const mesh = new Mesh(geometry, material); root.add(mesh); return mesh;
  };
  return { root, floor: make('oak', true), sky: make('sky'), lamp: make('light', true), tree: make('leaf') };
}
function compile(material: MeshStandardMaterial) {
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as WebGLRenderer); return shader;
}

it('renders cloud/sun/moon/stars on the existing sky without more draws or textures', () => {
  const { root, sky, lamp } = room(), count = root.children.length, originalEmission = lamp.material.emissiveIntensity;
  lamp.material.emissive.setRGB(.7, .5, .3);
  const originalColor = lamp.material.emissive.clone();
  const controller = bindCafeSky(root), shader = compile(sky.material);
  expect(shader.fragmentShader).toContain('outgoingLight = cafeRenderedSky()');
  expect(shader.fragmentShader).toContain('moonDot'); expect(shader.fragmentShader).toContain('cafeSkyNoise');
  expect(shader.fragmentShader).toContain('starCell'); expect(shader.fragmentShader).not.toContain('uniform sampler2D cafe');
  expect(shader.vertexShader).toContain('mat3( viewMatrix ) * cafeSkyDirection');
  expect(shader.vertexShader).toContain('gl_Position.z = gl_Position.w');
  expect(shader.fragmentShader).toContain('normalize( vCafeSkyDirection )');
  expect(shader.fragmentShader).not.toContain('cameraPosition');
  expect(root.children).toHaveLength(count); expect(sky.material.userData.giSky).toBe(true);
  const night = sampleDaylight(new Date(2026, 11, 5, 0), .7); controller.update(night);
  expect(shader.uniforms.cafeCloudCover!.value).toBe(.7);
  expect((shader.uniforms.cafeSkyTop!.value as Vector3).toArray()).toEqual(night.skyTop);
  expect(shader.uniforms.cafeMoonVisible!.value).toBeGreaterThan(.9);
  expect(lamp.material.emissiveIntensity).toBeGreaterThan(originalEmission);
  expect(lamp.material.emissive.toArray()).toEqual(INCANDESCENT_RGB);
  controller.update(sampleDaylight(new Date(2026, 11, 5, 12), 0));
  expect(lamp.material.emissive.equals(originalColor)).toBe(true);
  controller.dispose(); expect(shader.uniforms.cafeSkyActive!.value).toBe(0);
  expect(lamp.material.emissiveIntensity).toBe(originalEmission);
  expect(lamp.material.emissive.equals(originalColor)).toBe(true);
});

it('reuses all twelve box triangles at far depth and restores geometry and material state', () => {
  const { root, sky } = room(), geometry = sky.geometry;
  sky.castShadow = sky.receiveShadow = true;
  const original = { side: sky.material.side, depthWrite: sky.material.depthWrite, depthTest: sky.material.depthTest, depthFunc: sky.material.depthFunc, fog: sky.material.fog };
  const controller = bindCafeSky(root);
  expect(sky.material.side).toBe(BackSide); expect(sky.material.depthWrite).toBe(false);
  expect(sky.material.depthTest).toBe(true); expect(sky.material.depthFunc).toBe(LessEqualDepth);
  expect(sky.frustumCulled).toBe(false); expect(sky.castShadow).toBe(false); expect(sky.receiveShadow).toBe(false);
  expect(sky.geometry.index!.count).toBe(36); expect(sky.geometry.index!.array).toEqual(geometry.index!.array);
  const corners = sky.geometry.getAttribute('cafeSkyDirection');
  for (let i = 0; i < corners.count; i++) for (const value of [corners.getX(i), corners.getY(i), corners.getZ(i)]) expect(Math.abs(value)).toBe(1);
  let disposed = false; sky.geometry.addEventListener('dispose', () => { disposed = true; });
  controller.dispose(); expect(disposed).toBe(true); expect(sky.geometry).toBe(geometry);
  expect(sky.frustumCulled).toBe(true); expect(sky.castShadow).toBe(true); expect(sky.receiveShadow).toBe(true);
  for (const [key, value] of Object.entries(original)) expect(sky.material[key as keyof typeof original]).toBe(value);
  expect(sky.material.userData.giSky).toBeUndefined();
});

it('decodes translated nonuniform quantization without inheriting thin-box parallax', () => {
  const { root, sky } = room(), box = new BoxGeometry(), source = box.getAttribute('position');
  const packed = new Int16Array(source.count * 3);
  for (let i = 0; i < source.count; i++) {
    packed[i * 3] = source.getX(i) * 65534; packed[i * 3 + 1] = source.getY(i) * 65534; packed[i * 3 + 2] = source.getZ(i) * 65534;
  }
  box.setAttribute('position', new BufferAttribute(packed, 3, true)); sky.geometry = box;
  sky.scale.set(6, 2, .015); sky.position.set(0, 1.9, -8.8); root.position.set(17, -3, 9);
  const controller = bindCafeSky(root), direction = sky.geometry.getAttribute('cafeSkyDirection');
  for (let i = 0; i < direction.count; i++) {
    expect(Math.abs(direction.getX(i))).toBeCloseTo(1, 6); expect(Math.abs(direction.getY(i))).toBeCloseTo(1, 6); expect(Math.abs(direction.getZ(i))).toBeCloseTo(1, 6);
  }
  const shader = compile(sky.material);
  expect(shader.vertexShader).not.toContain('cameraPosition');
  expect(shader.fragmentShader).toContain('cafeSkyNoise( ray * 950.0 )');
  expect(shader.fragmentShader).toContain('vec3 starUv = ray * 350.0');
  controller.dispose(); expect(sky.geometry).toBe(box);
});

it('preserves other indexed material groups and suppresses only sky shadow writes', () => {
  const root = new Group(), sky = new MeshStandardMaterial(), wood = new MeshStandardMaterial(); sky.name = 'sky'; wood.name = 'oak';
  const geometry = new BoxGeometry(); geometry.clearGroups(); geometry.addGroup(0, 30, 0); geometry.addGroup(30, 6, 1);
  const mesh = new Mesh(geometry, [sky, wood]); mesh.castShadow = true; root.add(mesh);
  let before = 0, after = 0; mesh.onBeforeShadow = () => { before++; }; mesh.onAfterShadow = () => { after++; };
  const beforeHook = mesh.onBeforeShadow, afterHook = mesh.onAfterShadow, controller = bindCafeSky(root);
  expect(mesh.castShadow).toBe(true); expect(mesh.geometry.groups).toEqual(geometry.groups);
  expect(mesh.geometry.getAttribute('position').array).toEqual(geometry.getAttribute('position').array);
  const depth = new MeshStandardMaterial(), renderer = {} as WebGLRenderer, camera = new PerspectiveCamera(), scene = new Scene();
  const skyGroup = mesh.geometry.groups[0] as unknown as Group, otherGroup = mesh.geometry.groups[1] as unknown as Group;
  mesh.onBeforeShadow(renderer, scene, camera, camera, mesh.geometry, depth, skyGroup);
  expect(depth.depthWrite).toBe(false); expect(depth.colorWrite).toBe(false);
  mesh.onAfterShadow(renderer, scene, camera, camera, mesh.geometry, depth, skyGroup);
  expect(depth.depthWrite).toBe(true); expect(depth.colorWrite).toBe(true);
  mesh.onBeforeShadow(renderer, scene, camera, camera, mesh.geometry, depth, otherGroup);
  expect(depth.depthWrite).toBe(true); expect(depth.colorWrite).toBe(true);
  mesh.onAfterShadow(renderer, scene, camera, camera, mesh.geometry, depth, otherGroup);
  expect(before).toBe(2); expect(after).toBe(2);
  controller.dispose(); expect(mesh.onBeforeShadow).toBe(beforeHook); expect(mesh.onAfterShadow).toBe(afterHook);
});

it('composes time tint after the bake and adds bounded warm practicals to probe-lit indoor surfaces', () => {
  const { root, floor, tree } = room(); bindCafeBake(root, new Texture(), bake);
  const controller = bindCafeSky(root), floorShader = compile(floor.material), treeShader = compile(tree.material);
  expect(floorShader.fragmentShader).toContain('lightMapTexel.rgb * lightMapTexel.a * lightMapIntensity');
  expect(floorShader.fragmentShader).toContain('reflectedLight.indirectDiffuse *= cafeBakeTint');
  expect(floorShader.fragmentShader).toContain('vCafeClockWorld.z > -4.94');
  expect(treeShader.fragmentShader).not.toContain('reflectedLight.indirectDiffuse *= cafeBakeTint');
  expect(treeShader.fragmentShader).toContain('float warm');
  expect(treeShader.fragmentShader).toContain('if ( cafeNight > 0.0 )');
  expect(treeShader.fragmentShader).toContain('vCafeClockWorld.z > -4.94');
  expect(treeShader.fragmentShader).toContain('vCafeClockWorld.z < 3.12');
  expect(treeShader.fragmentShader).toContain('vec3( -2.0, 2.5, -0.6 )');
  expect(treeShader.fragmentShader).toContain('reflectedLight.indirectSpecular *= cafeBakeTint');
  controller.update(sampleDaylight(new Date(2026, 11, 5, 0), 0));
  expect((floorShader.uniforms.cafeBakeTint!.value as Vector3).x).toBeLessThan(.1);
  controller.dispose();
});

it('updates the Ultra sky without tinting its solved diffuse and reflected radiance twice', () => {
  const { root, floor, sky } = room(), controller = bindCafeSky(root, { baked: false });
  const shader = compile(floor.material);
  expect(shader.fragmentShader).not.toContain('reflectedLight.indirectDiffuse *= cafeBakeTint');
  expect(shader.fragmentShader).not.toContain('reflectedLight.directDiffuse *=');
  expect(shader.fragmentShader).not.toContain('float warm');
  expect(shader.fragmentShader).not.toContain('reflectedLight.indirectSpecular *= cafeBakeTint');
  expect(compile(sky.material).fragmentShader).toContain('outgoingLight = cafeRenderedSky()'); controller.dispose();
});

it('attaches dynamic coat and hand lighting once while preserving actual Pixel rim and strand fur', () => {
  const { root } = room(), controller = bindCafeSky(root), subject = new Group();
  const material = new MeshStandardMaterial(); material.name = 'cat_fur';
  const pelt = new Mesh(new BoxGeometry(), material), phase = new Texture();
  phase.userData.vertexCount = pelt.geometry.getAttribute('position').count;
  applyResidentTextures(pelt, material, { body: new Texture(), eye: new Texture(), flow: new Texture(), strand: new Texture(), coat: new Texture(), phase }, 'pixel');
  const hand = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); subject.add(pelt, hand);
  const authoredKey = material.customProgramCacheKey();
  controller.attachSubject(subject); controller.attachSubject(subject);
  const shader = compile(material), handShader = compile(hand.material);
  expect(JSON.parse(material.customProgramCacheKey())).toEqual(expect.arrayContaining(JSON.parse(authoredKey)));
  expect(shader.fragmentShader).toContain('float pixelRim');
  expect(shader.fragmentShader).toContain('float furTaper');
  expect(shader.vertexShader).toContain('furPhase = texelFetch');
  expect(shader.vertexShader).toContain('vCafeClockWorld = ( modelMatrix * vec4( transformed');
  for (const result of [shader, handShader]) {
    expect(result.fragmentShader.match(/float warm =/g)).toHaveLength(1);
    expect(result.fragmentShader.match(/reflectedLight.indirectSpecular \*= cafeBakeTint/g)).toHaveLength(1);
    expect(result.fragmentShader).not.toContain('reflectedLight.indirectDiffuse *= cafeBakeTint');
  }
  controller.update(sampleDaylight(new Date(2026, 11, 5, 0), 0));
  expect(shader.uniforms.cafePractical!.value).toBe(1);
  expect(handShader.uniforms.cafePractical!.value).toBe(1);
  controller.dispose();
});

it('never adds practical or diffuse tint to an Ultra dynamic subject', () => {
  const { root } = room(), controller = bindCafeSky(root, { baked: false });
  const subject = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); controller.attachSubject(subject);
  const shader = compile(subject.material);
  expect(shader.fragmentShader).not.toContain('float warm');
  expect(shader.fragmentShader).not.toContain('reflectedLight.indirectDiffuse *= cafeBakeTint');
  expect(shader.fragmentShader).not.toContain('reflectedLight.directDiffuse *='); controller.dispose();
});
