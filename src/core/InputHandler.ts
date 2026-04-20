import { vec3, mat4 } from "gl-matrix";
import type { AppStateMachine } from "./AppStateMachine";
import type { SceneManager } from "./SceneManager";
import type { CutManager } from "../cutting/CutManager";
import type { MeshPart } from "../mesh/MeshPart";

// Raw mouse state 
interface MouseState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  startX: number;
  startY: number;
  isDown: boolean;
  button: number;
}

// Orbit state
interface OrbitState {
  enabled: boolean;
  theta: number; // horizontal angle (radians)
  phi: number; // vertical angle  (radians)
  radius: number; // distance from target
  target: vec3;
}

export class InputHandler {
  private canvas!: HTMLCanvasElement;
  private stateMachine!: AppStateMachine;
  private scene!: SceneManager;
  private cutManager!: CutManager;

  // Mouse
  private mouse: MouseState = {
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    startX: 0,
    startY: 0,
    isDown: false,
    button: -1,
  };

  // Orbit
  private orbit: OrbitState = {
    enabled: true,
    theta: 0.4,
    phi: 1.1,
    radius: 8.0,
    target: vec3.fromValues(0, 0, 0),
  };

  // Drag
  private draggedPart: MeshPart | null = null;
  private dragPlaneNormal: vec3 = vec3.create();
  private dragPlanePoint: vec3 = vec3.create();
  private dragOffset: vec3 = vec3.create();

  // Bound listeners (needed for removeEventListener)
  private _onMouseDown = this.onMouseDown.bind(this);
  private _onMouseMove = this.onMouseMove.bind(this);
  private _onMouseUp = this.onMouseUp.bind(this);
  private _onWheel = this.onWheel.bind(this);
  private _onKeyDown = this.onKeyDown.bind(this);
  private _onResize = this.onResize.bind(this);

  // Init 
  init(
    canvas: HTMLCanvasElement,
    stateMachine: AppStateMachine,
    scene: SceneManager,
    cutManager: CutManager,
  ): void {
    this.canvas = canvas;
    this.stateMachine = stateMachine;
    this.scene = scene;
    this.cutManager = cutManager;

    this.canvas.addEventListener("mousedown", this._onMouseDown);
    this.canvas.addEventListener("mousemove", this._onMouseMove);
    this.canvas.addEventListener("mouseup", this._onMouseUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: true });
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("resize", this._onResize);

    // init orbit position
    this.updateCameraFromOrbit();
  }

  // Mouse Down ──
  private onMouseDown(e: MouseEvent): void {
    this.mouse.isDown = true;
    this.mouse.button = e.button;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    this.mouse.prevX = e.clientX;
    this.mouse.prevY = e.clientY;
    this.mouse.startX = e.clientX;
    this.mouse.startY = e.clientY;

    const state = this.stateMachine.getState();

    if (state === "CUT" && e.button === 0) {
      // start cut gesture
      this.cutManager.startCut(e.clientX, e.clientY);
      return;
    }

    if (state === "NAVIGATE" && e.button === 0) {
      // try to pick a mesh part for dragging
      const hit = this.raycastParts(e.clientX, e.clientY);
      if (hit) {
        this.beginDrag(hit, e.clientX, e.clientY);
        this.stateMachine.enterDragging();
      }
    }
  }

  // Mouse Move ──
  private onMouseMove(e: MouseEvent): void {
    const dx = e.clientX - this.mouse.prevX;
    const dy = e.clientY - this.mouse.prevY;

    this.mouse.prevX = e.clientX;
    this.mouse.prevY = e.clientY;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;

    const state = this.stateMachine.getState();

    if (state === "CUT" && this.mouse.isDown) {
      this.cutManager.updateCut(e.clientX, e.clientY);
      return;
    }

    if (state === "DRAGGING" && this.mouse.isDown && this.draggedPart) {
      this.moveDraggedPart(e.clientX, e.clientY);
      return;
    }

    if (state === "NAVIGATE" && this.mouse.isDown && e.button === 0) {
      if (this.orbit.enabled) {
        this.orbitCamera(dx, dy);
      }
    }
  }

  // Mouse Up 
  private onMouseUp(e: MouseEvent): void {
    const state = this.stateMachine.getState();

    if (state === "CUT" && e.button === 0) {
      // only commit if drag was long enough
      const dragLen = Math.hypot(
        e.clientX - this.mouse.startX,
        e.clientY - this.mouse.startY,
      );
      if (dragLen > 10) {
        this.cutManager.commitCut(
          this.mouse.startX,
          this.mouse.startY,
          e.clientX,
          e.clientY,
        );
      } else {
        this.cutManager.cancelCut();
      }
    }

    if (state === "DRAGGING") {
      this.endDrag();
      this.stateMachine.exitDragging();
    }

    this.mouse.isDown = false;
    this.mouse.button = -1;
  }

  // Wheel — zoom 
  private onWheel(e: WheelEvent): void {
    if (!this.stateMachine.is("NAVIGATE")) return;
    this.orbit.radius = Math.max(
      2,
      Math.min(30, this.orbit.radius + e.deltaY * 0.01),
    );
    this.updateCameraFromOrbit();
  }

  // Keyboard 
  private onKeyDown(e: KeyboardEvent): void {
    switch (e.key.toLowerCase()) {
      case "c":
        this.stateMachine.toggleCut();
        break;
      case "r":
        this.resetOrbit();
        break;
      case "l":
        this.scene.lightingEnabled = !this.scene.lightingEnabled;
        break;
    }
  }

  // Resize ──
  private onResize(): void {
    this.scene.resize();
  }

  // Orbit camera 
  private orbitCamera(dx: number, dy: number): void {
    const sensitivity = 0.005;
    this.orbit.theta -= dx * sensitivity;
    this.orbit.phi = Math.max(
      0.1,
      Math.min(Math.PI - 0.1, this.orbit.phi - dy * sensitivity),
    );
    this.updateCameraFromOrbit();
  }

  // convert spherical orbit coords → cartesian camera position
  private updateCameraFromOrbit(): void {
    const { theta, phi, radius, target } = this.orbit;

    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    const cam = this.scene.camera;
    cam.position[0] = target[0] + radius * sinPhi * cosTheta;
    cam.position[1] = target[1] + radius * cosPhi;
    cam.position[2] = target[2] + radius * sinPhi * sinTheta;
    cam.target = vec3.clone(target);
  }

  private resetOrbit(): void {
    this.orbit.theta = 0.4;
    this.orbit.phi = 1.1;
    this.orbit.radius = 8.0;
    this.updateCameraFromOrbit();
  }

  // Enable / disable orbit (called by state machine) ───
  enableOrbit(): void {
    this.orbit.enabled = true;
  }
  disableOrbit(): void {
    this.orbit.enabled = false;
  }

  // Raycasting ──
  // Cast a ray from screen pixel → world space
  getRayFromScreen(
    screenX: number,
    screenY: number,
  ): { origin: vec3; dir: vec3 } {
    const canvas = this.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;

    // NDC coords [-1, 1]
    const ndcX = (screenX / w) * 2 - 1;
    const ndcY = -((screenY / h) * 2 - 1);

    // unproject near + far points
    const invVP = mat4.create();
    mat4.multiply(
      invVP,
      this.scene.getProjectionMatrix(),
      this.scene.getViewMatrix(),
    );
    mat4.invert(invVP, invVP);

    const nearPoint = vec3.fromValues(ndcX, ndcY, -1);
    const farPoint = vec3.fromValues(ndcX, ndcY, 1);

    // transform to world space
    const toWorld = (v: vec3): vec3 => {
      const v4 = [v[0], v[1], v[2], 1.0];
      const out = [
        invVP[0]*v4[0] + invVP[4]*v4[1] + invVP[8] *v4[2] + invVP[12]*v4[3],
        invVP[1]*v4[0] + invVP[5]*v4[1] + invVP[9] *v4[2] + invVP[13]*v4[3],
        invVP[2]*v4[0] + invVP[6]*v4[1] + invVP[10]*v4[2] + invVP[14]*v4[3],
        invVP[3]*v4[0] + invVP[7]*v4[1] + invVP[11]*v4[2] + invVP[15]*v4[3],
      ];
      return vec3.fromValues(out[0] / out[3], out[1] / out[3], out[2] / out[3]);
    };

    const worldNear = toWorld(nearPoint);
    const worldFar = toWorld(farPoint);

    const dir = vec3.create();
    vec3.subtract(dir, worldFar, worldNear);
    vec3.normalize(dir, dir);

    return { origin: worldNear, dir };
  }

  // Ray vs bounding sphere 
  private raycastParts(screenX: number, screenY: number): MeshPart | null {
    const { origin, dir } = this.getRayFromScreen(screenX, screenY);
    let closestDist = Infinity;
    let closestPart: MeshPart | null = null;

    for (const part of this.scene.getParts()) {
      const center = part.getWorldCenter();
      const radius = part.boundingRadius;

      // ray-sphere intersection
      const oc = vec3.create();
      vec3.subtract(oc, origin, center);

      const a = vec3.dot(dir, dir);
      const b = 2.0 * vec3.dot(oc, dir);
      const c = vec3.dot(oc, oc) - radius * radius;
      const disc = b * b - 4 * a * c;

      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / (2.0 * a);
        if (t > 0 && t < closestDist) {
          closestDist = t;
          closestPart = part;
        }
      }
    }

    return closestPart;
  }

  // Drag begin ──
  private beginDrag(part: MeshPart, screenX: number, screenY: number): void {
    this.draggedPart = part;
    part.isDragging = true;

    // drag plane faces the camera
    const cam = this.scene.camera;
    vec3.subtract(this.dragPlaneNormal, cam.position, cam.target);
    vec3.normalize(this.dragPlaneNormal, this.dragPlaneNormal);

    // plane passes through the part's world center
    vec3.copy(this.dragPlanePoint, part.getWorldCenter());

    // compute initial offset so piece doesn't snap to ray
    const hitPoint = this.getMouseOnDragPlane(screenX, screenY);
    if (hitPoint) {
      vec3.subtract(this.dragOffset, part.getWorldCenter(), hitPoint);
    } else {
      vec3.zero(this.dragOffset);
    }
  }

  // Drag move ───
  private moveDraggedPart(screenX: number, screenY: number): void {
    if (!this.draggedPart) return;

    const point = this.getMouseOnDragPlane(screenX, screenY);
    if (!point) return;

    // add offset so piece doesn't snap
    vec3.add(point, point, this.dragOffset);

    // compute delta from current world center
    const current = this.draggedPart.getWorldCenter();
    const delta = vec3.create();
    vec3.subtract(delta, point, current);

    this.draggedPart.translate(delta[0], delta[1], delta[2]);
  }

  // Drag end 
  private endDrag(): void {
    if (this.draggedPart) {
      this.draggedPart.isDragging = false;
      this.draggedPart = null;
    }
  }

  // Project mouse onto drag plane ─
  // ray-plane intersection: t = dot(planePoint - rayOrigin, planeNormal)
  //                              / dot(rayDir, planeNormal)
  private getMouseOnDragPlane(screenX: number, screenY: number): vec3 | null {
    const { origin, dir } = this.getRayFromScreen(screenX, screenY);

    const denom = vec3.dot(dir, this.dragPlaneNormal);
    if (Math.abs(denom) < 1e-6) return null; // ray parallel to plane

    const diff = vec3.create();
    vec3.subtract(diff, this.dragPlanePoint, origin);
    const t = vec3.dot(diff, this.dragPlaneNormal) / denom;

    if (t < 0) return null; // behind camera

    const point = vec3.create();
    vec3.scaleAndAdd(point, origin, dir, t);
    return point;
  }

  // Unproject for cut plane derivation ───
  // used by CutManager to build cut plane from drag start/end
  unprojectPoint(screenX: number, screenY: number, depth: number): vec3 {
    const canvas = this.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;

    const ndcX = (screenX / w) * 2 - 1;
    const ndcY = -((screenY / h) * 2 - 1);
    const ndcZ = depth * 2 - 1;

    const invVP = mat4.create();
    mat4.multiply(
      invVP,
      this.scene.getProjectionMatrix(),
      this.scene.getViewMatrix(),
    );
    mat4.invert(invVP, invVP);

    const v4 = [ndcX, ndcY, ndcZ, 1.0];
    const out = [
      invVP[0]*v4[0] + invVP[4]*v4[1] + invVP[8] *v4[2] + invVP[12]*v4[3],
      invVP[1]*v4[0] + invVP[5]*v4[1] + invVP[9] *v4[2] + invVP[13]*v4[3],
      invVP[2]*v4[0] + invVP[6]*v4[1] + invVP[10]*v4[2] + invVP[14]*v4[3],
      invVP[3]*v4[0] + invVP[7]*v4[1] + invVP[11]*v4[2] + invVP[15]*v4[3],
    ];

    return vec3.fromValues(out[0]/out[3], out[1]/out[3], out[2]/out[3]);
  }

  // Cleanup ─
  dispose(): void {
    this.canvas.removeEventListener("mousedown", this._onMouseDown);
    this.canvas.removeEventListener("mousemove", this._onMouseMove);
    this.canvas.removeEventListener("mouseup", this._onMouseUp);
    this.canvas.removeEventListener("wheel", this._onWheel);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("resize", this._onResize);
  }
}
