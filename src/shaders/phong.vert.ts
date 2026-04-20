export const phongVertSrc = 
`#version 300 es

in vec4 aPosition;
in vec3 aNormal;

uniform mat4 uModelMatrix;
uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;
uniform vec4 uLightPosition;
uniform highp int uKeyPressed;

out vec3 oTransformedNormals;
out vec3 oLightDirection;
out vec3 oViewerVector;

void main(void) {
  if (uKeyPressed == 1) {
    vec4 eyeCoordinates    = uViewMatrix * uModelMatrix * aPosition;
    oTransformedNormals    = mat3(uViewMatrix * uModelMatrix) * aNormal;
    oLightDirection        = vec3(uLightPosition - eyeCoordinates);
    oViewerVector          = -eyeCoordinates.xyz;
  } else {
    oTransformedNormals = vec3(0.0, 0.0, 0.0);
    oLightDirection     = vec3(0.0, 0.0, 0.0);
    oViewerVector       = vec3(0.0, 0.0, 0.0);
  }

  gl_Position = uProjectionMatrix * uViewMatrix * uModelMatrix * aPosition;
}
`;
