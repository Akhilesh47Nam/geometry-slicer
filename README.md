# Geometry Slicer

Real-time 3D mesh cutting tool with WebGL2 and TypeScript.

## What It Does

Load a 3D shape (cube, sphere, cylinder, torus), draw a line across it to cut it in half, drag the pieces around.

## Setup

```bash
npm install
npm run dev
```

## Controls

C - Toggle cut mode
R - Reset camera
L - Toggle lighting
Scroll - Zoom
Left Drag - Rotate camera or move piece

## Tech

- WebGL2
- TypeScript
- Vite
- gl-matrix

## Project Structure

src/
core/          - Camera, input, state machine
cutting/       - Cut logic and mesh slicing
mesh/          - Geometry and mesh parts
shaders/       - Phong vertex/fragment shaders
ui/            - HUD and buttons


## Known Issues

- Cut geometry deforms after slicing
- Cap normals render incorrectly
- Mesh pieces sometimes disappear

## How Cutting Works

1. Draw a line on screen
2. Unproject to 3D world space
3. Classify vertices above/below the cut plane
4. Split triangles at intersections
5. Generate cap face
6. Create two new mesh pieces

## Shading

Phong lighting with ambient, diffuse, specular components.
Light at [5, 8, 5]. Material colors vary per shape.

## Future

- Fix geometry deformation bug
- GLTF model loading
- Physics for pieces
- Undo/redo

