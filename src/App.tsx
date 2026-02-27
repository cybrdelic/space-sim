/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useRef, useMemo, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, useTexture } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';

const Earth = ({ debugMode = 0 }: { debugMode?: number }) => {
  const earthGroupRef = useRef<THREE.Group>(null);
  const { gl } = useThree();
  const maxAnisotropy = gl.capabilities.getMaxAnisotropy();

  // Load high-resolution textures
  // Switched to 'earth-day.jpg' which is much more vibrant and colorful than the grey 'blue-marble'
  const [colorMap, bumpMap, waterMap, cloudsMap, nightMap, bgTexture] = useTexture([
    'https://unpkg.com/three-globe/example/img/earth-day.jpg',
    'https://unpkg.com/three-globe/example/img/earth-topology.png',
    'https://unpkg.com/three-globe/example/img/earth-water.png',
    'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/earth_clouds_1024.png',
    'https://unpkg.com/three-globe/example/img/earth-night.jpg',
    'https://unpkg.com/three-globe/example/img/night-sky.png'
  ]);

  // Improve texture filtering and fix color spaces
  useEffect(() => {
    [colorMap, bumpMap, waterMap, cloudsMap, nightMap, bgTexture].forEach(texture => {
      texture.anisotropy = maxAnisotropy;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true; // CRITICAL: Apply filtering changes
    });
    
    // CRITICAL FIX for "too grey": Tell Three.js these are color textures, not linear data.
    // This restores the vibrant blues and greens of the Earth.
    colorMap.colorSpace = THREE.SRGBColorSpace;
    nightMap.colorSpace = THREE.SRGBColorSpace;
    bgTexture.colorSpace = THREE.SRGBColorSpace;

    // Ensure data maps are linear
    bumpMap.colorSpace = THREE.NoColorSpace;
    waterMap.colorSpace = THREE.NoColorSpace;
    cloudsMap.colorSpace = THREE.NoColorSpace;

    // Wrap settings
    cloudsMap.wrapS = THREE.RepeatWrapping;
    cloudsMap.wrapT = THREE.ClampToEdgeWrapping;
  }, [colorMap, bumpMap, waterMap, cloudsMap, nightMap, bgTexture]);

  // Position the sun far away for parallel light rays
  const sunPosition = useMemo(() => new THREE.Vector3(50, 20, 30), []);
  const sunDirection = useMemo(() => sunPosition.clone().normalize(), [sunPosition]);

  const cloudsUniforms = useMemo(() => ({
    cloudsMap: { value: cloudsMap },
    nightMap: { value: nightMap },
    sunDirection: { value: sunDirection },
    debugMode: { value: debugMode }
  }), [cloudsMap, nightMap, sunDirection]);

  useEffect(() => {
    cloudsUniforms.debugMode.value = debugMode;
  }, [debugMode, cloudsUniforms]);

  return (
    <group ref={earthGroupRef}>
      {/* Background Sky */}
      <mesh visible={debugMode === 0}>
        <sphereGeometry args={[100, 64, 64]} />
        <shaderMaterial
          uniforms={{ tMap: { value: bgTexture } }}
          vertexShader={`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform sampler2D tMap;
            varying vec2 vUv;
            void main() {
              vec3 color = texture2D(tMap, vUv).rgb;
              // Deepen the vacuum of space, boost the Milky Way stars
              color = pow(color, vec3(2.5)) * 2.5;
              // Add a very subtle cinematic blue/purple tint to the galaxy dust
              color *= vec3(0.9, 0.95, 1.0);
              gl_FragColor = vec4(color, 1.0);
            }
          `}
          side={THREE.BackSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Space is dark, very little ambient light */}
      <ambientLight intensity={0.05} visible={debugMode === 0} />
      
      {/* The Sun */}
      <directionalLight position={sunPosition} intensity={2.5} visible={debugMode === 0} />
      <mesh position={sunPosition} visible={debugMode === 0}>
        <sphereGeometry args={[1.2, 32, 32]} />
        <meshBasicMaterial color={[10, 9.5, 9]} toneMapped={false} />
      </mesh>

      {/* Earth Surface (Day) - Using PBR Material */}
      <mesh visible={debugMode === 0}>
        <sphereGeometry args={[2, 128, 128]} />
        <meshStandardMaterial
          map={colorMap}
          bumpMap={bumpMap}
          bumpScale={0.02}
          metalnessMap={waterMap}
          metalness={0.5}
          roughness={0.6}
        />
      </mesh>

      {/* Earth Surface (Night Lights) */}
      <mesh visible={debugMode === 0}>
        <sphereGeometry args={[2.001, 128, 128]} />
        <shaderMaterial
          uniforms={{
            tNight: { value: nightMap },
            sunDirection: { value: sunDirection }
          }}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            void main() {
              vUv = uv;
              vNormalWorld = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform sampler2D tNight;
            uniform vec3 sunDirection;
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            void main() {
              vec3 nightColor = texture2D(tNight, vUv).rgb;
              
              // Crush the blacks harder to remove background noise/brightness from oceans
              vec3 cityColor = pow(nightColor, vec3(3.0)) * 2.5;
              cityColor *= vec3(1.0, 0.8, 0.5); // Warm up the lights
              
              // Fade in night lights strictly on the night side
              float sunAngle = dot(vNormalWorld, sunDirection);
              float nightIntensity = smoothstep(0.05, -0.2, sunAngle);
              
              gl_FragColor = vec4(cityColor * nightIntensity, 1.0);
            }
          `}
          blending={THREE.AdditiveBlending}
          transparent={true}
          depthWrite={false}
        />
      </mesh>

      {/* Cloud Shadows */}
      <mesh visible={debugMode === 0}>
        <sphereGeometry args={[2.002, 128, 128]} />
        <shaderMaterial
          uniforms={{
            cloudsMap: { value: cloudsMap },
            sunDirection: { value: sunDirection }
          }}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            void main() {
              vUv = uv;
              vNormalWorld = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform sampler2D cloudsMap;
            uniform vec3 sunDirection;
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            void main() {
              float eps = 1e-4;
              // Increase offset to ensure we blur across texels (texture is 1024x512)
              vec2 off = vec2(3.0 / 1024.0, 3.0 / 512.0);
              float c0 = max(eps, texture2D(cloudsMap, vUv).r);
              float c1 = max(eps, texture2D(cloudsMap, vUv + vec2(off.x, off.y)).r);
              float c2 = max(eps, texture2D(cloudsMap, vUv + vec2(-off.x, off.y)).r);
              float c3 = max(eps, texture2D(cloudsMap, vUv + vec2(off.x, -off.y)).r);
              float c4 = max(eps, texture2D(cloudsMap, vUv + vec2(-off.x, -off.y)).r);
              
              // Reconstruct cloud density in log space to reduce quantization banding
              float logDens = log(c0)*0.34 + log(c1)*0.165 + log(c2)*0.165 + log(c3)*0.165 + log(c4)*0.165;
              float coverage = exp(logDens);
              
              float cloudAlpha = smoothstep(0.1, 0.6, coverage);
              
              float sunAngle = dot(vNormalWorld, sunDirection);
              float dayIntensity = smoothstep(0.0, 0.2, sunAngle);
              
              gl_FragColor = vec4(0.0, 0.0, 0.0, cloudAlpha * 0.6 * dayIntensity);
            }
          `}
          transparent={true}
          depthWrite={false}
        />
      </mesh>

      {/* Volumetric Clouds (Level 3 - Raymarched Shell) */}
      <mesh>
        <sphereGeometry args={[2.04, 128, 128]} />
        <shaderMaterial
          glslVersion={THREE.GLSL3}
          uniforms={cloudsUniforms}
          vertexShader={`
            out vec3 vPositionWorld;
            void main() {
              vPositionWorld = (modelMatrix * vec4(position, 1.0)).xyz;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform sampler2D cloudsMap;
            uniform sampler2D nightMap;
            uniform vec3 sunDirection;
            uniform int debugMode;
            in vec3 vPositionWorld;
            out vec4 fragColor;

            #define PI 3.14159265359

            vec2 getUV(vec3 p) {
                vec3 n = normalize(p);
                float u = 0.5 + atan(n.z, n.x) / (2.0 * PI);
                float v = 0.5 + asin(n.y) / PI;
                return vec2(u, v);
            }

            vec2 intersectSphere(vec3 ro, vec3 rd, float r) {
                float b = dot(ro, rd);
                float c = dot(ro, ro) - r * r;
                float h = b * b - c;
                if (h < 0.0) return vec2(-1.0);
                h = sqrt(h);
                return vec2(-b - h, -b + h);
            }

            float hash(vec3 p) {
                p = fract(p * 0.3183099 + .1);
                p *= 17.0;
                return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
            }

            float noise(vec3 x) {
                vec3 i = floor(x);
                vec3 f = fract(x);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                               mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                           mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                               mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
            }

            float fbm(vec3 p) {
                float f = 0.0;
                f += 0.5000 * noise(p); p = p * 2.02;
                f += 0.2500 * noise(p); p = p * 2.03;
                f += 0.1250 * noise(p); p = p * 2.01;
                f += 0.0625 * noise(p);
                return f;
            }

            void main() {
                if (debugMode == 1) {
                    vec2 uv = getUV(vPositionWorld);
                    fragColor = vec4(vec3(texture(cloudsMap, uv).r), 1.0);
                    return;
                }
                if (debugMode == 2) {
                    vec2 uv = getUV(vPositionWorld);
                    fragColor = vec4(fract(uv.x * 64.0), fract(uv.y * 64.0), 0.0, 1.0);
                    return;
                }
                if (debugMode == 4) {
                    vec2 uv = getUV(vPositionWorld);
                    vec2 duvdx = clamp(dFdx(uv), -0.0025, 0.0025);
                    vec2 duvdy = clamp(dFdy(uv), -0.0025, 0.0025);
                    float cov = textureGrad(cloudsMap, uv, duvdx, duvdy).r;
                    cov = smoothstep(0.2, 0.8, cov);
                    fragColor = vec4(vec3(cov), 1.0);
                    return;
                }

                vec3 ro = cameraPosition;
                vec3 rd = normalize(vPositionWorld - cameraPosition);

                float rInner = 2.002;
                float rOuter = 2.04;

                vec2 iOuter = intersectSphere(ro, rd, rOuter);
                if (iOuter.x < 0.0) discard;

                vec2 iInner = intersectSphere(ro, rd, rInner);

                float tMin = max(0.0, iOuter.x);
                float tMax = iInner.x > 0.0 ? iInner.x : iOuter.y;

                // Compute representative UV and its derivatives ONCE outside the loop
                vec3 pMid = ro + rd * (tMin + (tMax - tMin) * 0.5);
                vec2 uvMid = getUV(pMid);
                vec2 duvdx = clamp(dFdx(uvMid), -0.0025, 0.0025);
                vec2 duvdy = clamp(dFdy(uvMid), -0.0025, 0.0025);

                int steps = 25;
                float dt = (tMax - tMin) / float(steps);
                
                // Dithering to break up banding
                float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
                float t = tMin + dt * dither;

                float transmittance = 1.0;
                vec3 scatteredLight = vec3(0.0);

                for (int i = 0; i < 25; i++) {
                    vec3 p = ro + rd * t;
                    vec2 uv = getUV(p);
                    
                    float tau = 0.0;
                    if (debugMode == 3) {
                        // Nuclear test: procedural clouds only
                        tau = smoothstep(0.4, 0.6, fbm(p * 10.0));
                    } else {
                        // Sample inside the loop using textureGrad to preserve mipmaps but clamp LOD
                        float macro = textureGrad(cloudsMap, uv, duvdx, duvdy).r;
                        
                        // Treat as optical thickness (continuous), shape it
                        tau = pow(macro, 1.4);
                        tau = smoothstep(0.05, 0.95, tau);
                    }
                    
                    if (tau > 0.01) {
                        float h = clamp((length(p) - rInner) / (rOuter - rInner), 0.0, 1.0);
                        
                        // Split the field into two bands: broad stratiform + sharper convective
                        float base = fbm(p * 8.0);
                        float detail = fbm(p * 25.0);
                        
                        float noiseShape = 0.55 * base + 0.45 * detail;
                        
                        // Multiply tau by noise, then threshold ONLY the noise
                        float density = tau * noiseShape;
                        density = max(density - 0.25, 0.0);
                        
                        // Height profile: flat bottoms, fluffy tops
                        float heightProfile = smoothstep(0.0, 0.08, h) * smoothstep(1.0, 0.2, h);
                        density *= heightProfile * 15.0;

                        if (density > 0.01) {
                            float sunAngle = dot(normalize(p), sunDirection);
                            float dayIntensity = smoothstep(-0.1, 0.2, sunAngle);
                            
                            // Beer-Lambert extinction for lighting
                            float lightTransmittance = exp(-density * 2.0);
                            
                            float cosTheta = dot(rd, sunDirection);
                            // Henyey-Greenstein phase function approximation
                            float phase = 0.4 + 0.6 * pow(max(0.0, cosTheta), 4.0);
                            
                            vec3 S = vec3(1.0, 0.95, 0.9) * lightTransmittance * phase * dayIntensity * 2.5;
                            
                            // Night lights bleeding into clouds
                            vec3 cityLight = textureGrad(nightMap, uv, duvdx, duvdy).rgb;
                            cityLight = pow(cityLight, vec3(3.0)) * 2.5 * vec3(1.0, 0.8, 0.5);
                            float nightMix = smoothstep(0.1, -0.2, sunAngle);
                            S += cityLight * nightMix * exp(-h * 4.0) * 0.5;
                            
                            float dTrans = exp(-density * dt * 20.0);
                            scatteredLight += transmittance * (S * density * dt * 20.0);
                            transmittance *= dTrans;
                            
                            if (transmittance < 0.01) break;
                        }
                    }
                    t += dt;
                }

                fragColor = vec4(scatteredLight, 1.0 - transmittance);
            }
          `}
          transparent={true}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Volumetric Atmosphere (Raymarched) */}
      <mesh visible={debugMode === 0}>
        <sphereGeometry args={[2.3, 128, 128]} />
        <shaderMaterial
          uniforms={{
            sunDirection: { value: sunDirection }
          }}
          vertexShader={`
            varying vec3 vPositionWorld;
            void main() {
              vPositionWorld = (modelMatrix * vec4(position, 1.0)).xyz;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform vec3 sunDirection;
            varying vec3 vPositionWorld;
            void main() {
              vec3 cameraPos = cameraPosition;
              vec3 viewDir = normalize(vPositionWorld - cameraPos);
              
              float rEarth = 2.0;
              float rAtm = 2.3;
              
              float b = dot(cameraPos, viewDir);
              float c = dot(cameraPos, cameraPos);
              
              float detAtm = b * b - c + rAtm * rAtm;
              if (detAtm < 0.0) discard;
              
              float tNear = max(0.0, -b - sqrt(detAtm));
              float tFar = -b + sqrt(detAtm);
              
              float detEarth = b * b - c + rEarth * rEarth;
              if (detEarth > 0.0) {
                  float tNearEarth = -b - sqrt(detEarth);
                  if (tNearEarth > 0.0) {
                      tFar = min(tFar, tNearEarth);
                  }
              }
              
              int samples = 20;
              float stepSize = (tFar - tNear) / float(samples);
              float tCurrent = tNear + stepSize * 0.5;
              
              vec3 totalRayleigh = vec3(0.0);
              vec3 totalMie = vec3(0.0);
              float optDepthR = 0.0;
              float optDepthM = 0.0;
              
              float hR = 0.08;
              float hM = 0.02;
              
              vec3 betaR = vec3(0.05, 0.15, 0.38) * 15.0;
              vec3 betaM = vec3(0.02) * 15.0;
              
              for (int i = 0; i < 20; i++) {
                  vec3 pos = cameraPos + viewDir * tCurrent;
                  float height = length(pos) - rEarth;
                  
                  float dR = exp(-height / hR) * stepSize;
                  float dM = exp(-height / hM) * stepSize;
                  
                  optDepthR += dR;
                  optDepthM += dM;
                  
                  float bSun = dot(pos, sunDirection);
                  float cSun = dot(pos, pos);
                  float detSun = bSun * bSun - cSun + rAtm * rAtm;
                  float tSun = -bSun + sqrt(max(0.0, detSun));
                  
                  float optDepthSunR = 0.0;
                  float optDepthSunM = 0.0;
                  float stepSizeSun = tSun / 4.0;
                  float tCurrentSun = stepSizeSun * 0.5;
                  
                  for (int j = 0; j < 4; j++) {
                      vec3 posSun = pos + sunDirection * tCurrentSun;
                      float heightSun = length(posSun) - rEarth;
                      optDepthSunR += exp(-heightSun / hR) * stepSizeSun;
                      optDepthSunM += exp(-heightSun / hM) * stepSizeSun;
                      tCurrentSun += stepSizeSun;
                  }
                  
                  float detEarthSun = bSun * bSun - cSun + rEarth * rEarth;
                  float shadow = 1.0;
                  if (detEarthSun > 0.0 && -bSun - sqrt(detEarthSun) > 0.0) {
                      shadow = 0.0;
                  }
                  
                  vec3 attenuation = exp(-(betaR * (optDepthR + optDepthSunR) + betaM * (optDepthM + optDepthSunM)));
                  
                  totalRayleigh += dR * attenuation * shadow;
                  totalMie += dM * attenuation * shadow;
                  
                  tCurrent += stepSize;
              }
              
              float cosTheta = dot(viewDir, sunDirection);
              float phaseR = 3.0 / (16.0 * 3.14159) * (1.0 + cosTheta * cosTheta);
              float g = 0.85;
              float phaseM = 3.0 / (8.0 * 3.14159) * ((1.0 - g * g) * (1.0 + cosTheta * cosTheta)) / 
                             ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * cosTheta, 1.5));
              
              vec3 color = totalRayleigh * betaR * phaseR + totalMie * betaM * phaseM;
              
              color *= 3.0; // Boost brightness
              
              gl_FragColor = vec4(color, 1.0);
            }
          `}
          transparent={true}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>
    </group>
  );
};

export default function App() {
  const [debugMode, setDebugMode] = React.useState(0);

  return (
    <div className="w-full h-screen bg-[#050505] relative overflow-hidden font-sans">
      {/* Debug UI */}
      <div className="absolute top-4 left-4 z-50 flex flex-col gap-2 font-mono text-xs">
        <button onClick={() => setDebugMode(0)} className={`px-4 py-2 text-left rounded border transition-colors ${debugMode === 0 ? 'bg-white text-black border-white' : 'bg-black/80 text-white border-white/20 hover:bg-white/10'}`}>0: Normal Render</button>
        <button onClick={() => setDebugMode(1)} className={`px-4 py-2 text-left rounded border transition-colors ${debugMode === 1 ? 'bg-white text-black border-white' : 'bg-black/80 text-white border-white/20 hover:bg-white/10'}`}>1: Raw Clouds Texture (Implicit)</button>
        <button onClick={() => setDebugMode(2)} className={`px-4 py-2 text-left rounded border transition-colors ${debugMode === 2 ? 'bg-white text-black border-white' : 'bg-black/80 text-white border-white/20 hover:bg-white/10'}`}>2: UV Grid</button>
        <button onClick={() => setDebugMode(3)} className={`px-4 py-2 text-left rounded border transition-colors ${debugMode === 3 ? 'bg-white text-black border-white' : 'bg-black/80 text-white border-white/20 hover:bg-white/10'}`}>3: Procedural Only (Nuclear)</button>
        <button onClick={() => setDebugMode(4)} className={`px-4 py-2 text-left rounded border transition-colors ${debugMode === 4 ? 'bg-white text-black border-white' : 'bg-black/80 text-white border-white/20 hover:bg-white/10'}`}>4: Raw Clouds (Grad Clamped)</button>
      </div>

      <Canvas 
        camera={{ position: [0, 0, 6], fov: 45 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.4 }}
      >
        <Suspense fallback={null}>
          <Earth debugMode={debugMode} />
          <Stars radius={300} depth={60} count={3000} factor={2} saturation={0.5} fade={true} />
          <EffectComposer>
            <Bloom luminanceThreshold={1.0} luminanceSmoothing={0.5} intensity={2.0} mipmapBlur />
          </EffectComposer>
        </Suspense>
        <OrbitControls 
          enablePan={false} 
          enableZoom={true} 
          minDistance={2.5} 
          maxDistance={15} 
          // Auto-rotate is completely disabled
        />
      </Canvas>
      
      {/* Professional UI Overlay */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none z-10 flex flex-col justify-end p-8 md:p-12">
        <div className="flex justify-end">
          <div className="text-right text-white/40 font-mono text-[10px] uppercase tracking-widest space-y-1">
            <p>Data: NASA Earth Observatory</p>
            <p>Engine: WebGL / Three.js</p>
            <p>Render: Real-time PBR</p>
          </div>
        </div>
      </div>
    </div>
  );
}
