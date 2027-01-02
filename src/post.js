// The film camera: bloom on lamps, tone mapping, then vignette, grain and a gentle colour grade.
import * as THREE from '../vendor/three.module.min.js';
import {EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, OutputPass} from '../vendor/three.module.min.js';

const GRADE = {
  uniforms: {tDiffuse: {value: null}, uTime: {value: 0}, uSpeed: {value: 0}},
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uSpeed; varying vec2 vUv;
    void main(){
      vec2 d = vUv - .5; float r = dot(d, d);
      // Slight lens colour fringe, and streaking toward the edges at speed.
      vec3 c = vec3(texture2D(tDiffuse, vUv - d * r * .004).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + d * r * .004).b);
      float blur = uSpeed * smoothstep(.07, .4, r);
      if (blur > .001) {
        vec3 sum = c;
        for (int i = 1; i < 6; i++) sum += texture2D(tDiffuse, vUv - d * blur * .012 * float(i)).rgb;
        c = sum / 6.0;
      }
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, .94);
      c = mix(c, c * c * (3.0 - 2.0 * c), .22);
      c += vec3(-.012, .004, .016) * (1.0 - l) * (1.0 - l) + vec3(.016, .006, -.012) * l * l;
      c *= 1.0 - smoothstep(.12, .6, r) * .36;
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .028;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createFilm(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4});
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .2, .5, 1.1);
  const grade = new ShaderPass(GRADE);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(grade);
  let on = true;
  return {
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    enable(v) { on = v; },
    bloom(v) { bloom.strength = v; },
    render(time, speed) {
      if (!on) return renderer.render(scene, camera);
      grade.uniforms.uTime.value = time;
      grade.uniforms.uSpeed.value = Math.max(0, Math.min(1, (speed - 22) / 35));
      composer.render();
    },
  };
}
