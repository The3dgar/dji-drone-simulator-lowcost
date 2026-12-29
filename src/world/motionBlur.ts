import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Tiempo (s) que queda "abierta" la cámara. Más tiempo, más desenfoque. */
const EXPOSURE = 1 / 75;
/** Desenfoque máximo, como parte de la pantalla. */
const LIMIT = 0.022;
/** Movimiento de la cámara (m/s y rad/s) a partir del cual se nota. */
const MIN_SPEED = 0.8;
const MIN_TURN = 0.08;
/** Distancia (m) que se supone para lo que está por encima del horizonte. */
const FAR = 45;
/** Radio (m) de la zona nítida alrededor del drone. */
const DRONE_ZONE = 0.5;

const SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D image;
    uniform mat4 toWorld;
    uniform mat4 previousView;
    uniform vec3 eye;
    uniform vec3 drone; // x, y en pantalla y radio
    uniform float aspect;
    uniform float amount;
    varying vec2 vUv;

    /** 0 sobre el drone y 1 en el resto. */
    float background(vec2 uv) {
      if (drone.z <= 0.0) return 1.0;
      return smoothstep(0.75, 1.15, length((uv - drone.xy) * vec2(aspect, 1.0)) / drone.z);
    }

    void main() {
      vec3 sharp = texture2D(image, vUv).rgb;
      // Se supone que cada píxel muestra el suelo o algo lejano: alcanza para calcular su movimiento.
      vec4 far = toWorld * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 ray = normalize(far.xyz / far.w - eye);
      float reach = ray.y < -0.001 ? min(eye.y / -ray.y, ${FAR.toFixed(1)}) : ${FAR.toFixed(1)};
      vec4 before = previousView * vec4(eye + ray * reach, 1.0);
      vec2 motion = (vUv - (before.xy / before.w * 0.5 + 0.5)) * amount;
      float keep = background(vUv);
      motion *= keep * min(1.0, ${LIMIT} / max(length(motion), 0.00001));

      // Un desfase por píxel cambia las bandas por un grano fino.
      float jitter = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5;
      vec3 color = sharp * 0.5;
      float total = 0.5;
      for (int i = 0; i < 8; i++) {
        vec2 spot = vUv + motion * ((float(i) + 0.5 + jitter) / 8.0 - 0.5);
        // El drone no deja su color sobre el fondo.
        float weight = background(spot);
        color += texture2D(image, spot).rgb * weight;
        total += weight;
      }
      gl_FragColor = vec4(mix(sharp, color / total, keep), 1.0);
    }`,
};

/**
 * Difumina la imagen según cuánto se movió la cámara desde el cuadro anterior. El drone queda nítido.
 * Trabaja sobre la pantalla ya dibujada y no hace nada si la cámara está quieta,
 * porque guardar la escena con su profundidad es muy lento en gráficos integrados.
 */
export class MotionBlur {
  private image = new THREE.FramebufferTexture(1, 1);
  private readonly uniforms = {
    image: { value: this.image },
    toWorld: { value: new THREE.Matrix4() },
    previousView: { value: new THREE.Matrix4() },
    eye: { value: new THREE.Vector3() },
    drone: { value: new THREE.Vector3() },
    aspect: { value: 1 },
    amount: { value: 0 },
  };
  private readonly quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      ...SHADER, uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    }),
  );
  private readonly view = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly edge = new THREE.Vector3();
  private ready = false;

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  resize(width: number, height: number): void {
    this.image.dispose();
    this.image = new THREE.FramebufferTexture(width, height);
    this.image.minFilter = this.image.magFilter = THREE.LinearFilter;
    this.uniforms.image.value = this.image;
    this.uniforms.aspect.value = width / height;
    this.reset();
  }

  /** Olvida el cuadro anterior: se usa cuando la cámara salta. */
  reset(): void {
    this.ready = false;
  }

  /** Se llama después de dibujar la escena. `drone` es null si el drone no se ve. */
  apply(camera: THREE.PerspectiveCamera, drone: THREE.Vector3 | null, seconds: number): void {
    const { toWorld, previousView, eye, drone: zone, amount } = this.uniforms;
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const moving =
      seconds > 0 &&
      (eye.value.distanceTo(camera.position) > MIN_SPEED * seconds ||
        this.turn.angleTo(camera.quaternion) > MIN_TURN * seconds);
    eye.value.copy(camera.position);
    this.turn.copy(camera.quaternion);

    if (this.ready && moving) {
      toWorld.value.copy(this.view).invert();
      // Se mide por segundo, no por cuadro: se ve igual a 60 que a 120 fps.
      amount.value = Math.min(1, EXPOSURE / seconds);
      zone.value.z = 0;
      if (drone) {
        const size = DRONE_ZONE / Math.max(0.1, drone.distanceTo(camera.position));
        this.edge.copy(drone).project(camera);
        // El radio se mide en altos de pantalla, igual que la distancia en el shader.
        const radius = (size * camera.projectionMatrix.elements[5]!) / 2;
        zone.value.set(this.edge.x * 0.5 + 0.5, this.edge.y * 0.5 + 0.5, radius);
      }
      this.renderer.copyFramebufferToTexture(this.image);
      this.quad.render(this.renderer);
    }
    previousView.value.copy(this.view);
    this.ready = true;
  }
}
