import * as THREE from 'three';

/** Isotropic volumetric iron grain in metres: no UV stretch, tiles or seams. */
export function applyContinuousSteel(material, geometry, enabled, frame = new THREE.Matrix4()) {
  material.customProgramCacheKey = () => enabled ? 'matte-iron-grain-v4' : 'standard-surface';
  if (!enabled) { material.onBeforeCompile = () => {}; return; }
  material.onBeforeCompile = shader => {
    shader.uniforms.steelFrame = { value: frame };
    shader.uniforms.steelNormalFrame = { value: new THREE.Matrix3().getNormalMatrix(frame) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vSteelPosition;
      varying vec3 vSteelNormal;
      uniform mat4 steelFrame;
      uniform mat3 steelNormalFrame;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSteelPosition = (steelFrame * vec4(position, 1.0)).xyz;
      vSteelNormal = steelNormalFrame * normal;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vSteelPosition;
      varying vec3 vSteelNormal;
      float ironHash(vec3 p) {
        p = fract(p * vec3(.1031, .1030, .0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float ironGrain(vec3 p) {
        vec3 cell = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(ironHash(cell),ironHash(cell+vec3(1,0,0)),f.x),
                       mix(ironHash(cell+vec3(0,1,0)),ironHash(cell+vec3(1,1,0)),f.x),f.y),
                   mix(mix(ironHash(cell+vec3(0,0,1)),ironHash(cell+vec3(1,0,1)),f.x),
                       mix(ironHash(cell+vec3(0,1,1)),ironHash(cell+vec3(1,1,1)),f.x),f.y),f.z);
      }
    `).replace('#include <map_fragment>', `
      // Continuous mill scale and rolling grain, sampled in physical metres.
      // Broad, low-contrast variation remains visible without a repeated photo.
      float grainCoverage = 1.0-smoothstep(.5,2.0,length(fwidth(vSteelPosition*5000.0)));
      float rollingCoverage = 1.0-smoothstep(.5,2.0,length(fwidth(vSteelPosition*vec3(1800.0,1800.0,75.0))));
      float ironTone = .220 + .008*(ironGrain(vSteelPosition*47.0)-.5)
                           + .012*(ironGrain(vSteelPosition*210.0)-.5)
                           + .018*(ironGrain(vSteelPosition*900.0)-.5)
                           + .045*(ironGrain(vSteelPosition*vec3(1800.0,1800.0,75.0))-.5)*rollingCoverage
                           + .014*(ironGrain(vSteelPosition*5000.0)-.5)*grainCoverage;
      diffuseColor.rgb = vec3(ironTone*.94,ironTone*.99,ironTone*1.03);
    `).replace('#include <opaque_fragment>', `
      // Gentle form shading without specular light or environment reflections.
      float ironForm = .72 + .28*abs(dot(normalize(vSteelNormal),normalize(vec3(.35,.8,.45))));
      outgoingLight = diffuseColor.rgb*ironForm + totalEmissiveRadiance;
      #include <opaque_fragment>
    `);
  };
}
