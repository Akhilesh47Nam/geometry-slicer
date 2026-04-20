export const phongFragSrc = 
`#version 300 es
precision highp float;

in vec3 oTransformedNormals;
in vec3 oLightDirection;
in vec3 oViewerVector;

uniform vec3 uLightAmbient;
uniform vec3 uLightDiffuse;
uniform vec3 uLightSpecular;

uniform vec3  uMaterialAmbient;
uniform vec3  uMaterialDiffuse;
uniform vec3  uMaterialSpecular;
uniform float uMaterialShininess;

uniform highp int uKeyPressed;

out vec4 fragColor;

void main(void) {
  vec3 phong_ADS_Light;

  if (uKeyPressed == 1) {
    vec3 N = normalize(oTransformedNormals);
    vec3 L = normalize(oLightDirection);
    vec3 V = normalize(oViewerVector);
    vec3 R = reflect(-L, N);

    vec3 ambient  = uLightAmbient  * uMaterialAmbient;
    vec3 diffuse  = uLightDiffuse  * uMaterialDiffuse  * max(dot(L, N), 0.0);
    vec3 specular = uLightSpecular * uMaterialSpecular * pow(max(dot(R, V), 0.0), uMaterialShininess);

    phong_ADS_Light = ambient + diffuse + specular;
  } else {
    phong_ADS_Light = vec3(1.0, 1.0, 1.0);
  }

  fragColor = vec4(phong_ADS_Light, 1.0);
}
`;
