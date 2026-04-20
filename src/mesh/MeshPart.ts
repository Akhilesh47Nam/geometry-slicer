import { mat4, vec3 } from "gl-matrix";
import type { GeometryData, ShapeType } from "./primitives";

export interface Material {
  ambient: [number, number, number];
  diffuse: [number, number, number];
  specular: [number, number, number];
  shininess: number;
}

export const DEFAULT_MATERIAL: Material = {
  ambient: [0.1, 0.1, 0.15],
  diffuse: [0.4, 0.6, 1.0],
  specular: [0.8, 0.8, 0.8],
  shininess: 64.0,
};

// materials per shape
export const SHAPE_MATERIALS: Record<ShapeType, Material> = {
  cube: {
    ambient: [0.05, 0.1, 0.15],
    diffuse: [0.3, 0.6, 1.0],
    specular: [0.9, 0.9, 0.9],
    shininess: 80.0,
  },
  sphere: {
    ambient: [0.1, 0.05, 0.05],
    diffuse: [1.0, 0.3, 0.3],
    specular: [1.0, 1.0, 1.0],
    shininess: 128.0,
  },
  cylinder: {
    ambient: [0.05, 0.12, 0.05],
    diffuse: [0.3, 0.9, 0.4],
    specular: [0.8, 0.8, 0.8],
    shininess: 64.0,
  },
  torus: {
    ambient: [0.12, 0.08, 0.0],
    diffuse: [1.0, 0.7, 0.1],
    specular: [1.0, 0.9, 0.5],
    shininess: 96.0,
  },
};

export class MeshPart {
  // identity
  readonly id: string;

  // GPU objects
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private vboPosNorm: WebGLBuffer; // interleaved
  private ebo: WebGLBuffer;

  // geometry
  private indexCount: number;
  positions: Float32Array; // kept for cut math
  normals: Float32Array;
  indices: Uint16Array;

  // transform
  modelMatrix: mat4;
  private translation: vec3;

  // interaction
  isDragging: boolean = false;
  isSelected: boolean = false;

  // material
  material: Material;

  // bounding sphere (for raycasting)
  boundingRadius: number = 0;
  boundingCenter: vec3;

  constructor(
    gl: WebGL2RenderingContext,
    geometry: GeometryData,
    material: Material = DEFAULT_MATERIAL,
    id?: string,
  ) {
    this.gl = gl;
    this.material = { ...material };
    this.id = id ?? crypto.randomUUID();
    this.modelMatrix = mat4.create();
    this.translation = vec3.create();
    this.boundingCenter = vec3.create();

    // store geometry for cut math
    this.positions = geometry.positions;
    this.normals = geometry.normals;
    this.indices = geometry.indices;
    this.indexCount = geometry.indices.length;

    this.computeBoundingSphere();

    // create VAO
    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Failed to create VAO");
    this.vao = vao;

    // create VBO (interleaved: pos xyz + normal xyz = 6 floats per vert)
    const vbo = gl.createBuffer();
    if (!vbo) throw new Error("Failed to create VBO");
    this.vboPosNorm = vbo;

    // create EBO
    const ebo = gl.createBuffer();
    if (!ebo) throw new Error("Failed to create EBO");
    this.ebo = ebo;

    this.uploadToGPU();
  }

  // Upload geometry to GPU
  private uploadToGPU(): void {
    const gl = this.gl;
    const vertCount = this.positions.length / 3;

    // interleave positions and normals
    const interleaved = new Float32Array(vertCount * 6);
    for (let i = 0; i < vertCount; i++) {
      interleaved[i * 6 + 0] = this.positions[i * 3 + 0];
      interleaved[i * 6 + 1] = this.positions[i * 3 + 1];
      interleaved[i * 6 + 2] = this.positions[i * 3 + 2];
      interleaved[i * 6 + 3] = this.normals[i * 3 + 0];
      interleaved[i * 6 + 4] = this.normals[i * 3 + 1];
      interleaved[i * 6 + 5] = this.normals[i * 3 + 2];
    }

    gl.bindVertexArray(this.vao);

    // VBO
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboPosNorm);
    gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

    const stride = 6 * Float32Array.BYTES_PER_ELEMENT; // 24 bytes

    // aPosition - location 0
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(0);

    // aNormal - location 1
    gl.vertexAttribPointer(
      1,
      3,
      gl.FLOAT,
      false,
      stride,
      3 * Float32Array.BYTES_PER_ELEMENT,
    );
    gl.enableVertexAttribArray(1);

    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // EBO
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  // Bounding sphere
  private computeBoundingSphere(): void {
    let maxR = 0;
    const count = this.positions.length / 3;

    // centroid
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < count; i++) {
      cx += this.positions[i * 3 + 0];
      cy += this.positions[i * 3 + 1];
      cz += this.positions[i * 3 + 2];
    }
    cx /= count;
    cy /= count;
    cz /= count;
    vec3.set(this.boundingCenter, cx, cy, cz);

    // max distance from centroid
    for (let i = 0; i < count; i++) {
      const dx = this.positions[i * 3 + 0] - cx;
      const dy = this.positions[i * 3 + 1] - cy;
      const dz = this.positions[i * 3 + 2] - cz;
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r > maxR) maxR = r;
    }
    this.boundingRadius = maxR;
  }

  // Transform helpers
  translate(dx: number, dy: number, dz: number): void {
    vec3.add(this.translation, this.translation, [dx, dy, dz]);
    mat4.translate(this.modelMatrix, this.modelMatrix, [dx, dy, dz]);
  }

  setTranslation(x: number, y: number, z: number): void {
    // reset to identity then re-translate
    mat4.identity(this.modelMatrix);
    mat4.translate(this.modelMatrix, this.modelMatrix, [x, y, z]);
    vec3.set(this.translation, x, y, z);
  }

  getWorldCenter(): vec3 {
    const worldCenter = vec3.create();
    vec3.transformMat4(worldCenter, this.boundingCenter, this.modelMatrix);
    return worldCenter;
  }

  // Draw
  draw(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  // Cleanup
  dispose(): void {
    this.gl.deleteBuffer(this.vboPosNorm);
    this.gl.deleteBuffer(this.ebo);
    this.gl.deleteVertexArray(this.vao);
  }

  // Rebuild GPU buffers after cut
  // called by MeshCutter after it modifies positions/normals/indices
  rebuildBuffers(geometry: GeometryData): void {
    this.positions = geometry.positions;
    this.normals = geometry.normals;
    this.indices = geometry.indices;
    this.indexCount = geometry.indices.length;
    this.computeBoundingSphere();
    this.uploadToGPU();
  }
}
