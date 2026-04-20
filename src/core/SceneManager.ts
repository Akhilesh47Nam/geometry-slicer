import { mat4, vec3 } from "gl-matrix";
import { MeshPart, SHAPE_MATERIALS } from "../mesh/MeshPart";
// import type { Material } from "../mesh/MeshPart";
import { makeGeometry } from "../mesh/primitives";
import type { ShapeType } from "../mesh/primitives";
import { phongVertSrc } from "../shaders/phong.vert";
import { phongFragSrc } from "../shaders/phong.frag";

// Camera state
interface Camera {
  position: vec3;
  target: vec3;
  up: vec3;
  fov: number;
  near: number;
  far: number;
}

// Light state
interface Light {
  position: [number, number, number, number];
  ambient: [number, number, number];
  diffuse: [number, number, number];
  specular: [number, number, number];
}

// Shader uniform locations
interface PhongUniforms {
  modelMatrix: WebGLUniformLocation;
  viewMatrix: WebGLUniformLocation;
  projectionMatrix: WebGLUniformLocation;
  lightPosition: WebGLUniformLocation;
  lightAmbient: WebGLUniformLocation;
  lightDiffuse: WebGLUniformLocation;
  lightSpecular: WebGLUniformLocation;
  materialAmbient: WebGLUniformLocation;
  materialDiffuse: WebGLUniformLocation;
  materialSpecular: WebGLUniformLocation;
  materialShininess: WebGLUniformLocation;
  keyPressed: WebGLUniformLocation;
}

// Grid uniform locations
interface GridUniforms {
  viewMatrix: WebGLUniformLocation;
  projectionMatrix: WebGLUniformLocation;
}

export class SceneManager {
  // WebGL
  private gl!: WebGL2RenderingContext;
  private canvas!: HTMLCanvasElement;

  // Shader programs
  private phongProgram!: WebGLProgram;
  private gridProgram!: WebGLProgram;
  private phongUniforms!: PhongUniforms;
  private gridUniforms!: GridUniforms;

  // Scene objects
  private parts: MeshPart[] = [];

  // Camera
  camera: Camera = {
    position: vec3.fromValues(0, 3, 7),
    target: vec3.fromValues(0, 0, 0),
    up: vec3.fromValues(0, 1, 0),
    fov: 45 * (Math.PI / 180),
    near: 0.1,
    far: 100.0,
  };

  // Matrices
  private viewMatrix: mat4 = mat4.create();
  private projectionMatrix: mat4 = mat4.create();

  // Light
  private light: Light = {
    position: [-15.0, 8.0, 5.0, 1.0],
    ambient: [0.15, 0.15, 0.18],
    diffuse: [1.0, 1.0, 1.0],
    specular: [1.0, 1.0, 1.0],
  };

  // Lighting toggle
  lightingEnabled: boolean = true;

  // Grid
  private gridVao!: WebGLVertexArrayObject;
  private gridVbo!: WebGLBuffer;
  private gridVertCount: number = 0;

  // Render loop
  private rafId: number = 0;
  private running: boolean = false;

  // Init
  init(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;

    const gl = canvas.getContext("webgl2");
    if (!gl) throw new Error("WebGL2 not supported");
    this.gl = gl;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1.0);
    // gl.enable(gl.CULL_FACE);
    // gl.cullFace(gl.BACK);
    gl.clearColor(0.05, 0.05, 0.08, 1.0);
    // gl.clearColor(0.0, 0.0, 0.0, 1.0);
    // gl.clearColor(1.0, 1.0, 1.0, 1.0);

    this.phongProgram = this.createProgram(phongVertSrc, phongFragSrc);
    this.phongUniforms = this.getPhongUniforms();

    this.gridProgram = this.createGridProgram();
    this.gridUniforms = this.getGridUniforms();

    this.buildGrid(20, 1.0);
    this.resize();
  }

  // Shader compilation
  private createShader(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Failed to create shader");

    gl.shaderSource(shader, src);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(shader) ?? "Unknown error";
      gl.deleteShader(shader);
      throw new Error(`Shader compile error:\n${err}`);
    }

    return shader;
  }

  private createProgram(vertSrc: string, fragSrc: string): WebGLProgram {
    const gl = this.gl;
    const vert = this.createShader(gl.VERTEX_SHADER, vertSrc);
    const frag = this.createShader(gl.FRAGMENT_SHADER, fragSrc);

    const program = gl.createProgram();
    if (!program) throw new Error("Failed to create program");

    gl.attachShader(program, vert);
    gl.attachShader(program, frag);

    // bind attribute locations
    gl.bindAttribLocation(program, 0, "aPosition");
    gl.bindAttribLocation(program, 1, "aNormal");

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const err = gl.getProgramInfoLog(program) ?? "Unknown error";
      gl.deleteProgram(program);
      throw new Error(`SceneManager : Program link error:\n${err}`);
    }

    gl.detachShader(program, vert);
    gl.detachShader(program, frag);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    return program;
  }

  // Uniform location getters
  private getPhongUniforms(): PhongUniforms {
    const gl = this.gl;
    const p = this.phongProgram;

    const loc = (name: string) => {
      const l = gl.getUniformLocation(p, name);
      if (!l) console.warn(`[SceneManager] Uniform not found: ${name}`);
      return l as WebGLUniformLocation;
    };

    return {
      modelMatrix: loc("uModelMatrix"),
      viewMatrix: loc("uViewMatrix"),
      projectionMatrix: loc("uProjectionMatrix"),
      lightPosition: loc("uLightPosition"),
      lightAmbient: loc("uLightAmbient"),
      lightDiffuse: loc("uLightDiffuse"),
      lightSpecular: loc("uLightSpecular"),
      materialAmbient: loc("uMaterialAmbient"),
      materialDiffuse: loc("uMaterialDiffuse"),
      materialSpecular: loc("uMaterialSpecular"),
      materialShininess: loc("uMaterialShininess"),
      keyPressed: loc("uKeyPressed"),
    };
  }

  private getGridUniforms(): GridUniforms {
    const gl = this.gl;
    const p = this.gridProgram;
    return {
      viewMatrix: gl.getUniformLocation(
        p,
        "uViewMatrix",
      ) as WebGLUniformLocation,
      projectionMatrix: gl.getUniformLocation(
        p,
        "uProjectionMatrix",
      ) as WebGLUniformLocation,
    };
  }

  // Grid shader program
  private createGridProgram(): WebGLProgram {
    const vertSrc = 
    `#version 300 es
      in vec3 aPosition;
      uniform mat4 uViewMatrix;
      uniform mat4 uProjectionMatrix;
      void main() {
        gl_Position = uProjectionMatrix * uViewMatrix * vec4(aPosition, 1.0);
      }
    `;
    const fragSrc = 
    `#version 300 es
      precision highp float;
      out vec4 fragColor;
      void main() {
        fragColor = vec4(0.25, 0.25, 0.32, 0.6);
      }
    `;
    return this.createProgram(vertSrc, fragSrc);
  }

  // Build grid geometry
  private buildGrid(halfSize: number, step: number): void {
    const gl = this.gl;
    const verts: number[] = [];
    const y = -1.5; // floor level

    for (let x = -halfSize; x <= halfSize; x += step) {
      verts.push(x, y, -halfSize, x, y, halfSize);
    }
    for (let z = -halfSize; z <= halfSize; z += step) {
      verts.push(-halfSize, y, z, halfSize, y, z);
    }

    this.gridVertCount = verts.length / 3;

    const vao = this.gl.createVertexArray();
    if (!vao) throw new Error("Failed to create grid VAO");
    this.gridVao = vao;

    const vbo = this.gl.createBuffer();
    if (!vbo) throw new Error("Failed to create grid VBO");
    this.gridVbo = vbo;

    gl.bindVertexArray(this.gridVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // Resize
  resize(): void {
    const gl = this.gl;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    mat4.perspective(
      this.projectionMatrix,
      this.camera.fov,
      this.canvas.width / this.canvas.height,
      this.camera.near,
      this.camera.far,
    );
  }

  // MeshPart management
  addPart(part: MeshPart): void {
    this.parts.push(part);
  }

  removePart(id: string): void {
    const idx = this.parts.findIndex((p) => p.id === id);
    if (idx !== -1) {
      this.parts[idx].dispose();
      this.parts.splice(idx, 1);
    }
  }

  getParts(): MeshPart[] {
    return this.parts;
  }

  clearParts(): void {
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
  }

  // Load a shape - called by ShapeSwitcher
  loadShape(shape: ShapeType): void {
    this.clearParts();
    const geometry = makeGeometry(shape);
    const material = SHAPE_MATERIALS[shape];
    const part = new MeshPart(this.gl, geometry, material);
    this.addPart(part);
  }

  // Render one frame
  private render(): void {
    const gl = this.gl;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // build view matrix from camera
    mat4.lookAt(
      this.viewMatrix,
      this.camera.position,
      this.camera.target,
      this.camera.up,
    );

    // draw grid
    this.drawGrid();

    // draw all mesh parts with Phong shader
    gl.useProgram(this.phongProgram);
    const u = this.phongUniforms;

    // set view + projection - same for all parts
    gl.uniformMatrix4fv(u.viewMatrix, false, this.viewMatrix);
    gl.uniformMatrix4fv(u.projectionMatrix, false, this.projectionMatrix);

    // set light uniforms
    if (this.lightingEnabled) {
      gl.uniform1i(u.keyPressed, 1);
      gl.uniform4fv(u.lightPosition, this.light.position);
      gl.uniform3fv(u.lightAmbient, this.light.ambient);
      gl.uniform3fv(u.lightDiffuse, this.light.diffuse);
      gl.uniform3fv(u.lightSpecular, this.light.specular);
    } else {
      gl.uniform1i(u.keyPressed, 0);
    }

    // draw each part
    for (const part of this.parts) {
      // per-part model matrix
      gl.uniformMatrix4fv(u.modelMatrix, false, part.modelMatrix);

      // per-part material
      gl.uniform3fv(u.materialAmbient, part.material.ambient);
      gl.uniform3fv(u.materialDiffuse, part.material.diffuse);
      gl.uniform3fv(u.materialSpecular, part.material.specular);
      gl.uniform1f(u.materialShininess, part.material.shininess);

      part.draw();
    }

    gl.useProgram(null);
  }

  // Draw grid
  private drawGrid(): void {
    const gl = this.gl;
    gl.useProgram(this.gridProgram);

    gl.uniformMatrix4fv(this.gridUniforms.viewMatrix, false, this.viewMatrix);
    gl.uniformMatrix4fv(
      this.gridUniforms.projectionMatrix,
      false,
      this.projectionMatrix,
    );

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.bindVertexArray(this.gridVao);
    gl.drawArrays(gl.LINES, 0, this.gridVertCount);
    gl.bindVertexArray(null);

    gl.disable(gl.BLEND);
    gl.useProgram(null);
  }

  // Render loop
  start(): void {
    if (this.running) return;
    this.running = true;

    const loop = () => {
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  // Getters for InputHandler
  getViewMatrix(): mat4 {
    return this.viewMatrix;
  }
  getProjectionMatrix(): mat4 {
    return this.projectionMatrix;
  }
  getGL(): WebGL2RenderingContext {
    return this.gl;
  }
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  // Cleanup
  dispose(): void {
    this.stop();
    this.clearParts();
    this.gl.deleteBuffer(this.gridVbo);
    this.gl.deleteVertexArray(this.gridVao);
    this.gl.deleteProgram(this.phongProgram);
    this.gl.deleteProgram(this.gridProgram);
  }
}
