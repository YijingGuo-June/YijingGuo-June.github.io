import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

export async function readCloud(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  const bytes = await response.arrayBuffer();
  const header = new TextDecoder().decode(bytes.slice(0, 512)).split("end_header\n")[0];
  const count = Number(header.match(/element vertex (\d+)/)?.[1]);
  const offset = header.length + "end_header\n".length;
  if (!header.includes("format binary_little_endian 1.0") ||
      !Number.isSafeInteger(count) || offset + count * 15 !== bytes.byteLength) {
    throw new Error("Invalid point cloud");
  }
  const data = new DataView(bytes, offset);
  const xyz = new Float32Array(count * 3);
  const rgb = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) {
    const j = i * 15;
    xyz[i * 3] = data.getFloat32(j, true);
    xyz[i * 3 + 1] = data.getFloat32(j + 4, true);
    xyz[i * 3 + 2] = data.getFloat32(j + 8, true);
    rgb[i * 3] = data.getUint8(j + 12);
    rgb[i * 3 + 1] = data.getUint8(j + 13);
    rgb[i * 3 + 2] = data.getUint8(j + 14);
  }
  return { xyz, rgb, count };
}

function points(data, drawScale) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(data.xyz, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(data.rgb, 3, true));
  const material = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      sizeScale: { value: drawScale },
      angularFootprint: { value: 0 },
      cutaway: { value: new THREE.Vector3(1e6, 1e6, 1e6) },
      wallDirection: { value: new THREE.Vector2() },
      baseColor: { value: new THREE.Vector3(0.051, 0.09, 0.102) },
    },
    vertexShader: `
      uniform float sizeScale;
      uniform float angularFootprint;
      varying vec3 vColor;
      varying vec3 vPosition;
      varying float vDepth;
      void main() {
        vColor = color;
        vPosition = position;
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        vDepth = -eye.z;
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(sizeScale / max(0.20, vDepth), 1.25, 7.0);
        if (angularFootprint > 0.0) {
          float facing = vDepth / max(length(eye.xyz), 0.001);
          float diameter = angularFootprint / max(0.27, facing * facing);
          gl_PointSize = max(gl_PointSize, min(diameter, 24.0));
        }
      }
    `,
    fragmentShader: `
      uniform vec3 baseColor;
      uniform vec3 cutaway;
      uniform vec2 wallDirection;
      varying vec3 vColor;
      varying vec3 vPosition;
      varying float vDepth;
      void main() {
        if (vPosition.y > cutaway.x ||
            (vPosition.y > cutaway.y && dot(vPosition.xz, wallDirection) > cutaway.z)) discard;
        float r = length(gl_PointCoord - vec2(0.5));
        if (r > 0.53) discard;
        float haze = clamp((vDepth - 2.0) * 0.055, 0.0, 0.22);
        vec3 color = mix(vColor, baseColor, haze);
        color *= 1.0 - 0.09 * smoothstep(0.33, 0.53, r);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  return new THREE.Points(geometry, material);
}

function lineFrom(positions, color, segments = false) {
  const geometry = new THREE.BufferGeometry().setFromPoints(
    positions.map(position => new THREE.Vector3(...position))
  );
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.86, depthTest: false });
  const line = segments ? new THREE.LineSegments(geometry, mat) : new THREE.Line(geometry, mat);
  line.renderOrder = 2;
  return line;
}

function release(object) {
  if (!object) return;
  object.removeFromParent();
  object.traverse(node => {
    node.geometry?.dispose();
    node.material?.dispose();
  });
}

export class PointView {
  constructor(canvas, { still = false } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x0d171a, 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.012, 40);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !still;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 0.12;
    this.controls.maxDistance = 9;
    this.controls.maxPolarAngle = Math.PI * 0.94;
    this.controls.autoRotateSpeed = 0.8;
    this.controls.zoomSpeed = 0.67;
    this.controls.addEventListener("change", () => { this.dirty = true; });
    this.ground = this.sky = this.trajectory = this.active = null;
    this.dirty = true;
    this.visible = true;
    this.pixelRatio = 1;
    this.view = { yaw: 0.45, pitch: 0.42, distance: 2.65, target: [0, 0, 0] };
    if (!still) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement);
      this.intersectionObserver = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible) this.dirty = true;
      });
      this.intersectionObserver.observe(canvas.parentElement);
      this.renderer.setAnimationLoop(() => {
        if (!this.visible || this.canvas.hidden || document.hidden) return;
        this.controls.update();
        if (this.dirty) this.render();
      });
    }
  }

  resize(width = this.canvas.clientWidth, height = this.canvas.clientHeight, dpi = Math.min(devicePixelRatio, 2)) {
    if (!width || !height) return;
    this.pixelRatio = dpi;
    this.renderer.setPixelRatio(dpi);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.roomCamera) {
      this.roomCamera.aspect = this.camera.aspect;
      this.roomCamera.updateProjectionMatrix();
    }
    this.drawScale = Math.max(3.8, Math.min(8.8, 6.5 * Math.sqrt(width / 900))) * Math.sqrt(dpi);
    for (const layers of [this.ground, this.sky]) {
      if (layers) layers.material.uniforms.sizeScale.value = this.drawScale;
    }
    this.dirty = true;
  }

  setPose(yaw, pitch, distance, target = this.view.target) {
    const spin = this.controls.autoRotate;
    const damping = this.controls.enableDamping;
    this.controls.autoRotate = false;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.target.set(...target);
    const lateral = distance * Math.cos(pitch);
    this.camera.position.set(
      target[0] + lateral * Math.sin(yaw),
      target[1] + distance * Math.sin(pitch),
      target[2] + lateral * Math.cos(yaw),
    );
    this.controls.update();
    this.controls.enableDamping = damping;
    this.controls.autoRotate = spin;
    this.dirty = true;
  }

  reset() {
    if (this.roomCamera) {
      this.roomCamera = null;
      this.controls.minDistance = 0.12;
      this.controls.maxDistance = 9;
      this.controls.enableZoom = this.controls.enablePan = true;
    }
    const { yaw, pitch, distance, target } = this.view;
    this.setPose(yaw, pitch, distance, target);
  }

  enterRoom(room) {
    this.roomCamera = new THREE.PerspectiveCamera(room.fov, this.camera.aspect, this.camera.near, this.camera.far);
    this.roomCamera.position.fromArray(this.cameras[0].center);
    this.roomSamplesPerTurn = room.samplesPerTurn;
    // OrbitControls supplies the look direction while the rendered camera stays at the capture position.
    this.controls.minDistance = this.controls.maxDistance = 1;
    this.controls.enableZoom = this.controls.enablePan = false;
    this.turnRoom(room, 0);
  }

  turnRoom({ yaw, pitch }, revolutions) {
    this.setPose(yaw - 2 * Math.PI * revolutions, pitch, this.controls.minDistance, this.cameras[0].center);
  }

  move(key) {
    const yaw = this.controls.getAzimuthalAngle();
    const pitch = Math.PI / 2 - this.controls.getPolarAngle();
    const distance = this.camera.position.distanceTo(this.controls.target);
    const delta = 0.11;
    const target = this.controls.target.toArray();
    this.setPose(
      yaw + (key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0),
      THREE.MathUtils.clamp(pitch + (key === "ArrowUp" ? delta : key === "ArrowDown" ? -delta : 0), -1.2, 1.46),
      THREE.MathUtils.clamp(distance * (["+", "="].includes(key) ? 0.88 : key === "-" ? 1.14 : 1),
        this.controls.minDistance, this.controls.maxDistance),
      target,
    );
  }

  setCloud(data, spec) {
    release(this.ground);
    release(this.sky);
    release(this.trajectory);
    release(this.active);
    this.sky = this.active = null;
    this.ground = points(data, this.drawScale ?? 6.0);
    this.scene.add(this.ground);
    this.view = spec.view;
    this.cameras = spec.cameras;
    this.trajectory = new THREE.Group();
    this.cameraPath = null;
    if (this.cameras.length > 1) {
      this.cameraPath = lineFrom(this.cameras.map(cam => cam.center), 0x70d8c3);
      this.trajectory.add(this.cameraPath);
    }
    const marks = [];
    this.cameras.forEach(({ center, forward }) => {
      const end = center.map((value, i) => value + forward[i] * 0.042);
      marks.push(center, end);
      for (let axis = 0; axis < 3; axis++) {
        const plus = [...center], minus = [...center];
        plus[axis] += 0.010;
        minus[axis] -= 0.010;
        marks.push(plus, minus);
      }
    });
    if (this.cameras.length <= 16) this.trajectory.add(lineFrom(marks, 0xa1ebd9, true));
    this.scene.add(this.trajectory);
    this.highlight(0);
    this.reset();
  }

  highlight(index) {
    release(this.active);
    if (!this.cameras?.[index]) return;
    const camera = this.cameras[index];
    const geometry = new THREE.SphereGeometry(0.013, 14, 10);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff1ae, depthTest: false });
    this.active = new THREE.Mesh(geometry, mat);
    this.active.position.set(...camera.center);
    this.active.renderOrder = 3;
    this.active.visible = this.trajectory.visible;
    this.scene.add(this.active);
    this.dirty = true;
  }

  setPointCount(count) {
    this.ground?.geometry.setDrawRange(0, count);
    this.dirty = true;
  }

  setPathLength(count) {
    this.cameraPath?.geometry.setDrawRange(0, count);
    this.dirty = true;
  }

  setSky(data) {
    release(this.sky);
    this.sky = points(data, this.drawScale ?? 6.0);
    this.scene.add(this.sky);
    this.dirty = true;
  }

  showSky(show) {
    if (this.sky) this.sky.visible = show;
    this.dirty = true;
  }

  showCameras(show) {
    if (this.trajectory) this.trajectory.visible = show;
    if (this.active) this.active.visible = show;
    this.dirty = true;
  }

  spin(on) {
    this.controls.autoRotate = on;
  }

  render({ samplesPerTurn = this.roomCamera ? this.roomSamplesPerTurn : 0, cutaway } = {}) {
    const camera = this.roomCamera ?? this.camera;
    if (this.roomCamera) camera.quaternion.copy(this.camera.quaternion);
    if (this.ground) {
      const uniforms = this.ground.material.uniforms;
      // Project the spacing of panorama samples into display pixels and overlap their circular footprints.
      uniforms.angularFootprint.value = samplesPerTurn
        ? 1.6 * this.canvas.height * camera.projectionMatrix.elements[5] * Math.PI / samplesPerTurn
        : 0;
      if (cutaway) {
        uniforms.cutaway.value.set(cutaway.ceiling, cutaway.nearWall, cutaway.depth);
        uniforms.wallDirection.value.fromArray(cutaway.direction);
      } else {
        uniforms.cutaway.value.set(1e6, 1e6, 1e6);
      }
    }
    this.renderer.render(this.scene, camera);
    this.dirty = false;
  }
}
