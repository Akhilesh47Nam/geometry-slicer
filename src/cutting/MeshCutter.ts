import { vec3 } from "gl-matrix";
import type { GeometryData } from "../mesh/primitives";

/**
 * MeshCutter
 * ----------
 * Pure geometry utility. Accepts any GeometryData + a cutting plane and
 * returns two new GeometryData objects (above / below the plane).
 *
 * Algorithm:
 *  1. Classify every vertex as ABOVE (>= 0) or BELOW (< 0) the plane.
 *  2. Walk every triangle. If all verts share a side → assign whole tri.
 *     If the tri straddles the plane → compute the two edge-intersection
 *     points, split the tri into 2-3 sub-triangles on each side.
 *  3. Collect all intersection edge midpoints, sort them by angle around
 *     the plane normal to form a cap polygon, then triangulate (fan) and
 *     add to BOTH meshes with opposing normals so the cut face is solid.
 *
 * No external libraries are used for any of this math.
 */

export interface CutResult {
  above: GeometryData;
  below: GeometryData;
}

// plane: represented by point + unit normal vector
export interface CutPlane {
  normal: vec3; // unit normal
  point: vec3; // any point on the plane
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function planeDist(plane: CutPlane, p: vec3): number {
  return (
    plane.normal[0] * (p[0] - plane.point[0]) +
    plane.normal[1] * (p[1] - plane.point[1]) +
    plane.normal[2] * (p[2] - plane.point[2])
  );
}

// Linear interpolation along an edge where it crosses the plane.
// Returns t ∈ [0,1] and the interpolated position + normal.
function edgeIntersect(
  pA: vec3,
  nA: vec3,
  dA: number,
  pB: vec3,
  nB: vec3,
  dB: number,
): { pos: vec3; norm: vec3; t: number } {
  const t = dA / (dA - dB); // guaranteed dA - dB ≠ 0 (different signs)
  const pos = vec3.create();
  const norm = vec3.create();
  vec3.lerp(pos, pA, pB, t);
  vec3.lerp(norm, nA, nB, t);
  vec3.normalize(norm, norm);
  return { pos, norm, t };
}

// ─── Mesh Builder ─────────────────────────────────────────────────────────────

class MeshBuilder {
  positions: number[] = [];
  normals: number[] = [];
  indices: number[] = [];

  // map from a string key → vertex index (deduplication)
  private cache = new Map<string, number>();

  addVertex(pos: vec3, norm: vec3): number {
    const key = `${pos[0].toFixed(6)},${pos[1].toFixed(6)},${pos[2].toFixed(6)}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;

    const idx = this.positions.length / 3;
    this.positions.push(pos[0], pos[1], pos[2]);
    this.normals.push(norm[0], norm[1], norm[2]);
    this.cache.set(key, idx);
    return idx;
  }

  addTri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  toGeometry(): GeometryData {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      indices: new Uint16Array(this.indices),
    };
  }
}

// ─── Main Export ───────────────────────────────────────────────────────────────

export class MeshCutter {
  /**
   * Slice geometry by a plane. Returns { above, below }.
   * Works with any GeometryData — no shape-specific logic.
   */
  static cut(geometry: GeometryData, plane: CutPlane): CutResult {
    const { positions, normals, indices } = geometry;
    const vertCount = positions.length / 3;

    // 1. Classify every vertex
    const dist = new Float32Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      const p = vec3.fromValues(
        positions[i * 3],
        positions[i * 3 + 1],
        positions[i * 3 + 2],
      );
      dist[i] = planeDist(plane, p);
    }

    const above = new MeshBuilder();
    const below = new MeshBuilder();

    // Intersection points collected for cap generation
    const capPoints: vec3[] = [];

    // 2. Process each triangle
    const triCount = indices.length / 3;

    for (let t = 0; t < triCount; t++) {
      const ia = indices[t * 3];
      const ib = indices[t * 3 + 1];
      const ic = indices[t * 3 + 2];

      const pa = vec3.fromValues(
        positions[ia * 3],
        positions[ia * 3 + 1],
        positions[ia * 3 + 2],
      );
      const pb = vec3.fromValues(
        positions[ib * 3],
        positions[ib * 3 + 1],
        positions[ib * 3 + 2],
      );
      const pc = vec3.fromValues(
        positions[ic * 3],
        positions[ic * 3 + 1],
        positions[ic * 3 + 2],
      );

      const na = vec3.fromValues(
        normals[ia * 3],
        normals[ia * 3 + 1],
        normals[ia * 3 + 2],
      );
      const nb = vec3.fromValues(
        normals[ib * 3],
        normals[ib * 3 + 1],
        normals[ib * 3 + 2],
      );
      const nc = vec3.fromValues(
        normals[ic * 3],
        normals[ic * 3 + 1],
        normals[ic * 3 + 2],
      );

      const da = dist[ia];
      const db = dist[ib];
      const dc = dist[ic];

      const sA = da >= 0;
      const sB = db >= 0;
      const sC = dc >= 0;

      // All on same side → assign whole triangle
      if (sA === sB && sB === sC) {
        const dst = sA ? above : below;
        const i0 = dst.addVertex(pa, na);
        const i1 = dst.addVertex(pb, nb);
        const i2 = dst.addVertex(pc, nc);
        dst.addTri(i0, i1, i2);
        continue;
      }

      // Straddling — build vertex arrays ordered [above..., below...]
      // Collect verts with their side
      type V = { p: vec3; n: vec3; d: number };
      const verts: V[] = [
        { p: pa, n: na, d: da },
        { p: pb, n: nb, d: db },
        { p: pc, n: nc, d: dc },
      ];

      const aboveVerts: V[] = verts.filter((v) => v.d >= 0);
      const belowVerts: V[] = verts.filter((v) => v.d < 0);

      // Find edge-plane intersections
      // For each pair of edges that cross the plane, compute intersection
      const intersections: { pos: vec3; norm: vec3 }[] = [];

      const edges: [number, number][] = [
        [0, 1],
        [1, 2],
        [2, 0],
      ];
      for (const [ei, ej] of edges) {
        const vi = verts[ei];
        const vj = verts[ej];
        if ((vi.d >= 0) !== (vj.d >= 0)) {
          const { pos, norm } = edgeIntersect(
            vi.p,
            vi.n,
            vi.d,
            vj.p,
            vj.n,
            vj.d,
          );
          intersections.push({ pos, norm });
          capPoints.push(vec3.clone(pos));
        }
      }

      if (intersections.length < 2) continue; // degenerate, skip
      const [iX, iY] = intersections;

      // Add to ABOVE mesh
      // The above side has 1 or 2 original verts + 2 intersection verts
      // CRITICAL: preserve winding order (CCW when viewed from outside)
      if (aboveVerts.length === 1) {
        // 1 above vert, 2 intersection verts → forms 1 triangle
        const v0 = above.addVertex(aboveVerts[0].p, aboveVerts[0].n);
        const v1 = above.addVertex(iX.pos, iX.norm);
        const v2 = above.addVertex(iY.pos, iY.norm);
        // Winding: v0 → v1 → v2 (CCW from normal perspective)
        above.addTri(v0, v1, v2);
      } else if (aboveVerts.length === 2) {
        // 2 above verts, 2 intersection verts → forms a quad = 2 triangles
        // The order matters: we need to maintain consistent winding
        const v0 = above.addVertex(aboveVerts[0].p, aboveVerts[0].n);
        const v1 = above.addVertex(aboveVerts[1].p, aboveVerts[1].n);
        const vx = above.addVertex(iX.pos, iX.norm);
        const vy = above.addVertex(iY.pos, iY.norm);
        
        // Build quad as two triangles, preserving CCW winding
        // Triangle 1: v0, v1, vx
        above.addTri(v0, v1, vx);
        // Triangle 2: v1, vy, vx
        above.addTri(v1, vy, vx);
      }

      // Add to BELOW mesh
      // Same logic but winding is reversed (CW from outside perspective = CCW from inside)
      if (belowVerts.length === 1) {
        const v0 = below.addVertex(belowVerts[0].p, belowVerts[0].n);
        const v1 = below.addVertex(iX.pos, iX.norm);
        const v2 = below.addVertex(iY.pos, iY.norm);
        // Reverse winding for below
        below.addTri(v0, v2, v1);
      } else if (belowVerts.length === 2) {
        const v0 = below.addVertex(belowVerts[0].p, belowVerts[0].n);
        const v1 = below.addVertex(belowVerts[1].p, belowVerts[1].n);
        const vx = below.addVertex(iX.pos, iX.norm);
        const vy = below.addVertex(iY.pos, iY.norm);
        
        // Reverse winding for below
        below.addTri(v0, vx, v1);
        below.addTri(v1, vx, vy);
      }
    }

    // 3. Generate cap faces
    if (capPoints.length >= 3) {
      MeshCutter.addCap(above, below, capPoints, plane.normal);
    }

    return {
      above: above.toGeometry(),
      below: below.toGeometry(),
    };
  }

  /**
   * Build a cap polygon from intersection points and add it to both meshes
   * with opposing normals so the interior face looks solid.
   *
   * Steps:
   *  1. Compute centroid of cap points.
   *  2. Build a local 2-D basis on the cut plane.
   *  3. Sort points by angle (atan2) around centroid.
   *  4. Fan-triangulate from centroid.
   *  5. Add to both meshes with proper face orientation.
   */
  private static addCap(
    above: MeshBuilder,
    below: MeshBuilder,
    capPoints: vec3[],
    planeNormal: vec3,
  ): void {
    // Deduplicate nearby points
    const EPS = 1e-4;
    const unique: vec3[] = [];
    for (const p of capPoints) {
      const dup = unique.some((q) => vec3.distance(p, q) < EPS);
      if (!dup) unique.push(p);
    }
    if (unique.length < 3) return;

    // centroid
    const centroid = vec3.create();
    for (const p of unique) vec3.add(centroid, centroid, p);
    vec3.scale(centroid, centroid, 1 / unique.length);

    // local basis for angle computation (2D coordinate system on the plane)
    const basisX = vec3.create();
    // pick an arbitrary non-parallel vector to the plane normal
    const arbitrary =
      Math.abs(planeNormal[0]) < 0.9
        ? vec3.fromValues(1, 0, 0)
        : vec3.fromValues(0, 1, 0);
    vec3.cross(basisX, planeNormal, arbitrary);
    vec3.normalize(basisX, basisX);

    const basisY = vec3.create();
    vec3.cross(basisY, planeNormal, basisX);
    vec3.normalize(basisY, basisY);

    // sort by angle around centroid
    const sorted = unique.slice().sort((a, b) => {
      const da = vec3.create();
      vec3.subtract(da, a, centroid);
      const db = vec3.create();
      vec3.subtract(db, b, centroid);
      const angA = Math.atan2(vec3.dot(da, basisY), vec3.dot(da, basisX));
      const angB = Math.atan2(vec3.dot(db, basisY), vec3.dot(db, basisX));
      return angA - angB;
    });

    const n = sorted.length;

    // Cap normals: above faces UP (+normal), below faces DOWN (-normal)
    const capNormAbove = vec3.clone(planeNormal);
    const capNormBelow = vec3.negate(vec3.create(), planeNormal);

    const cA = above.addVertex(centroid, capNormAbove);
    const cB = below.addVertex(centroid, capNormBelow);

    // Fan triangulation from centroid
    // CRITICAL: winding order is opposite for the two meshes
    for (let i = 0; i < n; i++) {
      const p0 = sorted[i];
      const p1 = sorted[(i + 1) % n];

      // above — wind CCW when viewed from the +normal direction
      const a0 = above.addVertex(p0, capNormAbove);
      const a1 = above.addVertex(p1, capNormAbove);
      above.addTri(cA, a0, a1);

      // below — wind CCW when viewed from the -normal direction (= CW from +normal view)
      const b0 = below.addVertex(p0, capNormBelow);
      const b1 = below.addVertex(p1, capNormBelow);
      below.addTri(cB, b1, b0);
    }
  }
}