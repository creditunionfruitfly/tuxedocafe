/** Shader uses deformed/skinned positions and the final (normal-mapped) world normal. */
export const GI_SAMPLING_GLSL = `
uniform highp sampler3D cafeGi0;
uniform highp sampler3D cafeGi1;
uniform highp sampler3D cafeGi2;
uniform highp sampler3D cafeGi3;
uniform float cafeGiActive;
uniform vec3 cafeGiMin;
uniform vec3 cafeGiMax;
uniform vec3 cafeGiSize;
varying vec3 vCafeGiPosition;
void cafeIndirect(vec3 position, vec3 normal, vec3 reflection, float roughness, out vec3 diffuse, out vec3 glossy) {
  vec3 p = clamp((position + normal * 0.08 - cafeGiMin) / (cafeGiMax - cafeGiMin), 0.0, 1.0);
  // Clamp to texel centers before packing: trilinear taps stay in one slab.
  p = (p * (cafeGiSize - 1.0) + 0.5) / cafeGiSize;
  // Use receiver location, not the clamped probe location: garden meshes
  // must never inherit the room's increased practical irradiance.
  // The staff recess behind the counter is inside the room, as in cafe-sky.
  bool behindBar = position.x < -0.15 && position.z > -6.58;
  bool indoor = (position.z > -4.94 || behindBar) && position.z < 3.12 && abs(position.x) < 5.05 && position.y > -0.1 && position.y < 3.4;
  p.z = p.z * 0.5 + (indoor ? 0.0 : 0.5);
  vec3 mean = texture(cafeGi0, p).rgb;
  mat3 gradient = mat3(texture(cafeGi1, p).rgb, texture(cafeGi2, p).rgb, texture(cafeGi3, p).rgb);
  diffuse = max(vec3(0.0), mean + gradient * normal);
  // Undo the cosine convolution for a narrow glossy lobe; rough reflection approaches E(N)/pi.
  float spread = roughness * roughness;
  vec3 direction = normalize(mix(reflection, normal, spread));
  glossy = max(vec3(0.0), mean + mix(1.5, 1.0, spread) * (gradient * direction)) * RECIPROCAL_PI;
}`;
export function giVertexShader(source: string): string {
  return source.replace('#include <common>', '#include <common>\nvarying vec3 vCafeGiPosition;')
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vec4 cafeGiPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  cafeGiPosition = batchingMatrix * cafeGiPosition;
#endif
#ifdef USE_INSTANCING
  cafeGiPosition = instanceMatrix * cafeGiPosition;
#endif
vCafeGiPosition = (modelMatrix * cafeGiPosition).xyz;`);
}
export function giFragmentShader(source: string): string {
  return source.replace('#include <common>', `#include <common>\n${GI_SAMPLING_GLSL}`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
if (cafeGiActive > 0.5) {
vec3 cafeReflection = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
cafeIndirect(vCafeGiPosition, inverseTransformDirection(normal, viewMatrix), cafeReflection, material.roughness, irradiance, radiance);
clearcoatRadiance = radiance;
iblIrradiance = vec3(0.0);
}`);
}
