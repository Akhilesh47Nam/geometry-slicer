import { vec3 } from "gl-matrix";
import type { SceneManager } from "../core/SceneManager";
import type { InputHandler } from "../core/InputHandler";
import type { AppStateMachine } from "../core/AppStateMachine";
import { MeshCutter, type CutPlane } from "./MeshCutter";
import { MeshPart } from "../mesh/MeshPart";
// import { DEFAULT_MATERIAL } from "../mesh/MeshPart";

/**
 * CutManager
 * ----------
 * Central controller for all cutting logic.
 * Owns:
 *   - Cut gesture state (start / update / commit / cancel)
 *   - Preview line drawing on the 2-D overlay canvas
 *   - Cut-plane construction from 2-D drag → 3-D world space
 *   - Dispatching to MeshCutter and registering resulting MeshParts
 *
 * No UI or rendering code lives anywhere else for cuts.
 */

export class CutManager {
  private scene!: SceneManager;
  private input!: InputHandler;
  private stateMachine!: AppStateMachine;

  // 2-D overlay canvas for drawing the cut line preview
  private overlayCanvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;

  // Current gesture
  private cutting: boolean = false;
  private startX: number = 0;
  private startY: number = 0;
  private currentX: number = 0;
  private currentY: number = 0;

  // Callback fired after a successful cut (used by HUD to update part count)
  onCutComplete?: (partCount: number) => void;

  // Init 

  init(
    scene: SceneManager,
    input: InputHandler,
    stateMachine: AppStateMachine,
    overlayCanvas: HTMLCanvasElement,
  ): void {
    this.scene = scene;
    this.input = input;
    this.stateMachine = stateMachine;
    this.overlayCanvas = overlayCanvas;

    const ctx = overlayCanvas.getContext("2d");
    if (!ctx) throw new Error("CutManager: failed to get 2D context");
    this.ctx = ctx;
  }

  // Gesture API (called by InputHandler) 

  startCut(x: number, y: number): void {
    this.cutting = true;
    this.startX = x;
    this.startY = y;
    this.currentX = x;
    this.currentY = y;
    this.drawPreview();
  }

  updateCut(x: number, y: number): void {
    if (!this.cutting) return;
    this.currentX = x;
    this.currentY = y;
    this.drawPreview();
  }

  commitCut(x0: number, y0: number, x1: number, y1: number): void {
    this.clearPreview();
    this.cutting = false;

    if (!this.stateMachine.is("CUT")) return;

    this.performCut(x0, y0, x1, y1);
  }

  cancelCut(): void {
    this.clearPreview();
    this.cutting = false;
  }

  // Preview line 

  private drawPreview(): void {
    const { ctx, overlayCanvas, startX, startY, currentX, currentY } = this;
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    ctx.save();

    // main cut line
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(currentX, currentY);
    ctx.strokeStyle = "rgba(255, 100, 100, 0.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = performance.now() / 50; // animate
    ctx.stroke();

    // glow layer
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(currentX, currentY);
    ctx.strokeStyle = "rgba(255, 80, 80, 0.25)";
    ctx.lineWidth = 8;
    ctx.setLineDash([]);
    ctx.stroke();

    // endpoint dots
    ctx.setLineDash([]);
    for (const [px, py] of [
      [startX, startY],
      [currentX, currentY],
    ] as [number, number][]) {
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 100, 100, 0.9)";
      ctx.fill();
    }

    ctx.restore();
  }

  private clearPreview(): void {
    const { ctx, overlayCanvas } = this;
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  // Core cut logic 

  private performCut(x0: number, y0: number, x1: number, y1: number): void {
    const parts = this.scene.getParts();
    if (parts.length === 0) return;

    const cutPlane = this.buildCutPlane(x0, y0, x1, y1);
    if (!cutPlane) return;

    // We cut ALL current parts that intersect the plane.
    // Parts that don't intersect are kept unchanged.
    const partsToAdd: MeshPart[] = [];
    const idsToRemove: string[] = [];

    for (const part of parts) {
      // Transform plane into part's local space
      const localPlane = this.transformPlaneToLocal(cutPlane, part);

      const result = MeshCutter.cut(
        {
          positions: part.positions,
          normals: part.normals,
          indices: part.indices,
        },
        localPlane,
      );

      // If one side is empty, the cut missed this part — skip
      if (
        result.above.indices.length === 0 ||
        result.below.indices.length === 0
      ) {
        continue;
      }

      idsToRemove.push(part.id);

      // Create two new MeshParts, inherit material + model matrix
      const gl = this.scene.getGL();

      const abovePart = new MeshPart(gl, result.above, { ...part.material });
      // Copy model matrix so the pieces appear in the same place
      for (let i = 0; i < 16; i++) {
        abovePart.modelMatrix[i] = part.modelMatrix[i];
      }

      const belowPart = new MeshPart(gl, result.below, { ...part.material });
      for (let i = 0; i < 16; i++) {
        belowPart.modelMatrix[i] = part.modelMatrix[i];
      }

      partsToAdd.push(abovePart, belowPart);
    }

    // Apply changes
    for (const id of idsToRemove) {
      this.scene.removePart(id);
    }
    for (const p of partsToAdd) {
      this.scene.addPart(p);
    }

    // Separate pieces visually with a small offset along the plane normal
    if (partsToAdd.length >= 2 && idsToRemove.length > 0) {
      this.separatePieces(partsToAdd, cutPlane);
    }

    const total = this.scene.getParts().length;
    this.onCutComplete?.(total);
  }

  /**
   * Build a world-space cut plane from the 2-D drag line.
   *
   * Strategy:
   *  - Unproject the start point at depth 0 and depth 1 → two world points.
   *  - The cut plane passes through the midpoint of the drag line and its
   *    normal = cross(dragDir_screen_in_world, cameraForward).
   *  - This produces a plane that is perpendicular to the camera view and
   *    aligned with the drag direction.
   */
  private buildCutPlane(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): CutPlane | null {
    // Unproject both start and end at near plane depth
    const p0near = this.input.unprojectPoint(x0, y0, 0.0);
    const p1near = this.input.unprojectPoint(x1, y1, 0.0);

    // Drag direction: end - start (in world space, at near plane)
    const dragDir = vec3.create();
    vec3.subtract(dragDir, p1near, p0near);
    if (vec3.length(dragDir) < 1e-6) return null;
    vec3.normalize(dragDir, dragDir);

    // Camera ray direction: use far point to get consistent depth
    const p0far = this.input.unprojectPoint(x0, y0, 1.0);
    const camForward = vec3.create();
    vec3.subtract(camForward, p0far, p0near);
    vec3.normalize(camForward, camForward);

    // Plane normal: perpendicular to both drag and camera direction
    // This creates a plane that "stands up" from the screen along the drag line
    const normal = vec3.create();
    vec3.cross(normal, dragDir, camForward);
    
    if (vec3.length(normal) < 1e-6) {
      // Drag is parallel to camera ray (drag is away from camera)
      // Fall back to a different basis
      const arbitrary = Math.abs(camForward[0]) < 0.9
        ? vec3.fromValues(1, 0, 0)
        : vec3.fromValues(0, 1, 0);
      vec3.cross(normal, camForward, arbitrary);
    }
    
    vec3.normalize(normal, normal);

    // Plane point: midpoint of the drag line (on near plane)
    const point = vec3.create();
    vec3.add(point, p0near, p1near);
    vec3.scale(point, point, 0.5);

    console.log('Cut plane:', { normal: [...normal], point: [...point] });

    return { normal, point };
  }

  /**
   * Transform the world-space plane into a part's local space.
   *
   * For our primitive shapes that only ever have translation transforms
   * (no rotation / non-uniform scale), the normal direction is unchanged and
   * only the plane point needs to be moved into local space.
   *
   * Full general implementation would require:
   *   1. Invert the model matrix.
   *   2. Transform plane.point by invModel.
   *   3. Transform plane.normal by transpose(invModel), then renormalize.
   * That is documented as a known simplification / future improvement.
   */
  private transformPlaneToLocal(plane: CutPlane, part: MeshPart): CutPlane {
    // Extract translation from model matrix (column 3: indices 12, 13, 14)
    const tx = part.modelMatrix[12];
    const ty = part.modelMatrix[13];
    const tz = part.modelMatrix[14];

    // Shift the plane point into local space by subtracting the translation
    const localPoint = vec3.fromValues(
      plane.point[0] - tx,
      plane.point[1] - ty,
      plane.point[2] - tz,
    );

    return {
      normal: vec3.clone(plane.normal),
      point: localPoint,
    };
  }

  /** Nudge pieces apart along the cut normal for visual feedback */
  private separatePieces(newParts: MeshPart[], plane: CutPlane): void {
    const OFFSET = 0.05;
    for (const part of newParts) {
      // classify by which side of the plane the part center sits on
      const center = part.getWorldCenter();
      const d =
        plane.normal[0] * (center[0] - plane.point[0]) +
        plane.normal[1] * (center[1] - plane.point[1]) +
        plane.normal[2] * (center[2] - plane.point[2]);

      const sign = d >= 0 ? 1 : -1;
      part.translate(
        plane.normal[0] * sign * OFFSET,
        plane.normal[1] * sign * OFFSET,
        plane.normal[2] * sign * OFFSET,
      );
    }
  }

  // Cleanup 

  dispose(): void {
    this.clearPreview();
  }
}
