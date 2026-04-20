// maintains all geometry structures

export interface GeometryData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
}

// Cube
export function makeCube(size: number = 1.0): GeometryData {
  const h = size / 2;

  // 6 faces × 4 verts — positions
  const positions = new Float32Array([
    // front
    -h, -h,  h,   h, -h,  h,   h,  h,  h,  -h,  h,  h,
    // back
    h, -h, -h,  -h, -h, -h,  -h,  h, -h,   h,  h, -h,
    // top
    -h,  h,  h,   h,  h,  h,   h,  h, -h,  -h,  h, -h,
    // bottom
    -h, -h, -h,   h, -h, -h,   h, -h,  h,  -h, -h,  h,
    // right
    h, -h,  h,   h, -h, -h,   h,  h, -h,   h,  h,  h,
    // left
    -h, -h, -h,  -h, -h,  h,  -h,  h,  h,  -h,  h, -h,
  ]);

  // flat normals per face
  const normals = new Float32Array([
    // front
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    // back
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    // top
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    // bottom
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    // right
    1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    // left
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
  ]);

  // 6 faces × 2 triangles × 3 indices
  const indices = new Uint16Array([
    0,  1,  2,   0,  2,  3,   // front
    4,  5,  6,   4,  6,  7,   // back
    8,  9, 10,   8, 10, 11,   // top
    12, 13, 14,  12, 14, 15,   // bottom
    16, 17, 18,  16, 18, 19,   // right
    20, 21, 22,  20, 22, 23,   // left
  ]);

  return { positions, normals, indices };
}

// Sphere
export function makeSphere(
  radius: number = 1.5,
  stacks: number = 32,
  slices: number = 32,
): GeometryData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= stacks; i++) {
    const phi = (i / stacks) * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let j = 0; j <= slices; j++) {
      const theta = (j / slices) * 2 * Math.PI;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const x = cosT * sinP;
      const y = cosP;
      const z = sinT * sinP;

      positions.push(x * radius, y * radius, z * radius);
      normals.push(x, y, z); // unit sphere → normal == position
    }
  }

  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = i * (slices + 1) + j;
      const b = a + slices + 1;

      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

// Cylinder
export function makeCylinder(
  radius: number = 1.0,
  height: number = 2.0,
  slices: number = 32,
): GeometryData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const h = height / 2;

  // side verts (top + bottom ring per slice)
  for (let i = 0; i <= slices; i++) {
    const theta = (i / slices) * 2 * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // top vert
    positions.push(cosT * radius, h, sinT * radius);
    normals.push(cosT, 0, sinT);

    // bottom vert
    positions.push(cosT * radius, -h, sinT * radius);
    normals.push(cosT, 0, sinT);
  }

  const sideCount = (slices + 1) * 2;

  // side indices
  for (let i = 0; i < slices; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2);
    indices.push(a + 1, a + 3, a + 2);
  }

  // top
  const topCenter = sideCount;
  positions.push(0, h, 0);
  normals.push(0, 1, 0);

  const topRingStart = topCenter + 1;
  for (let i = 0; i <= slices; i++) {
    const theta = (i / slices) * 2 * Math.PI;
    positions.push(Math.cos(theta) * radius, h, Math.sin(theta) * radius);
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < slices; i++) {
    indices.push(topCenter, topRingStart + i, topRingStart + i + 1);
  }

  // bottom
  const botCenter = topRingStart + slices + 1;
  positions.push(0, -h, 0);
  normals.push(0, -1, 0);

  const botRingStart = botCenter + 1;
  for (let i = 0; i <= slices; i++) {
    const theta = (i / slices) * 2 * Math.PI;
    positions.push(Math.cos(theta) * radius, -h, Math.sin(theta) * radius);
    normals.push(0, -1, 0);
  }
  for (let i = 0; i < slices; i++) {
    indices.push(botCenter, botRingStart + i + 1, botRingStart + i);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

// Torus
export function makeTorus(
  outerRadius: number = 1.2,
  tubeRadius: number = 0.4,
  radialSegs: number = 32,
  tubeSegs: number = 24,
): GeometryData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= radialSegs; i++) {
    const u = (i / radialSegs) * 2 * Math.PI;
    const cosU = Math.cos(u);
    const sinU = Math.sin(u);

    for (let j = 0; j <= tubeSegs; j++) {
      const v = (j / tubeSegs) * 2 * Math.PI;
      const cosV = Math.cos(v);
      const sinV = Math.sin(v);

      // position on torus surface
      const x = (outerRadius + tubeRadius * cosV) * cosU;
      const y = tubeRadius * sinV;
      const z = (outerRadius + tubeRadius * cosV) * sinU;

      positions.push(x, y, z);

      // normal = direction from tube center to surface point
      const cx = outerRadius * cosU;
      const cz = outerRadius * sinU;
      normals.push(x - cx, y, z - cz);
    }
  }

  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < tubeSegs; j++) {
      const a = i * (tubeSegs + 1) + j;
      const b = a + tubeSegs + 1;

      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

// Factory
export type ShapeType = "cube" | "sphere" | "cylinder" | "torus";

export function makeGeometry(shape: ShapeType): GeometryData {
  switch (shape) {
    case "cube":
      return makeCube();
    case "sphere":
      return makeSphere();
    case "cylinder":
      return makeCylinder();
    case "torus":
      return makeTorus();
  }
}
