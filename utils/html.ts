/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Extracts a complete HTML document from a string that might contain
 * conversational text, markdown code blocks, etc.
 */
export const extractHtmlFromText = (text: string): string => {
  if (!text) return "";

  // 1. Try to find a complete HTML document structure (most reliable)
  const htmlMatch = text.match(/(<!DOCTYPE html>|<html)[\s\S]*?<\/html>/i);
  if (htmlMatch) {
    return htmlMatch[0];
  }

  // 2. Fallback: Try to extract content from markdown code blocks
  const codeBlockMatch = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }

  // 3. Return raw text if no structure is found
  return text.trim();
};

/**
 * Injects CSS into the HTML to hide common text elements (like loading screens,
 * info overlays, instructions) and fit the canvas cleanly inside the viewport.
 */
export const hideBodyText = (html: string): string => {
  const cssToInject = `
    <style>
      #info, #loading, #ui, #instructions, .label, .overlay, #description {
        display: none !important;
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
      body {
        user-select: none !important;
        overflow: hidden !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      canvas {
        display: block !important;
        width: 100vw !important;
        height: 100vh !important;
      }
    </style>
  `;

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${cssToInject}</head>`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${cssToInject}</body>`);
  }
  return html + cssToInject;
};

/**
 * Three.js scenes are often slightly zoomed out.
 * Brings camera.position.set(x, y, z) closer to the origin by the given factor.
 */
export const zoomCamera = (html: string, zoomFactor: number = 0.8): string => {
  const regex = /camera\.position\.set\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)/g;

  return html.replace(regex, (_match, x, y, z) => {
    const newX = Number((parseFloat(x) * zoomFactor).toFixed(3));
    const newY = Number((parseFloat(y) * zoomFactor).toFixed(3));
    const newZ = Number((parseFloat(z) * zoomFactor).toFixed(3));
    return `camera.position.set(${newX}, ${newY}, ${newZ})`;
  });
};

/**
 * Injects a 3D exporter and screenshot script into a Three.js HTML page.
 * Supports GLB, GLTF, JSON, OBJ, PLY (with baked vertex RGB colors), STL, and PNG capture.
 */
export const inject3DExporter = (html: string): string => {
  // Preserve original constructor style (supports both `new THREE.WebGLRenderer` and named `new WebGLRenderer`)
  html = html.replace(
    /new\s+(?:THREE\.)?WebGLRenderer\s*\(\s*\{/g,
    "$& preserveDrawingBuffer: true, "
  );
  html = html.replace(
    /(new\s+(?:THREE\.)?WebGLRenderer\s*\()\s*\)/g,
    "$1{ preserveDrawingBuffer: true })"
  );

  // Expose scene on window regardless of namespace style
  html = html.replace(/new\s+(?:THREE\.)?Scene\s*\([^)]*\)/g, "(window.__VOXEL_SCENE__ = $&)");

  const importMap = `
    <script type="importmap">
      {
        "imports": {
          "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
          "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
        }
      }
    </script>
  `;

  if (!/type\s*=\s*["']importmap["']/i.test(html)) {
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${importMap}</head>`);
    } else if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, `$&${importMap}`);
    } else {
      html = importMap + html;
    }
  }

  const exporterScript = `
    <script type="module">
      import * as THREE from 'three';

      const FALLBACK_EXPORTERS_BASE = 'https://unpkg.com/three@0.160.0/examples/jsm/exporters/';

      let lastActiveScene = window.__VOXEL_SCENE__ || window.scene || null;
      let lastActiveCamera = window.__VOXEL_CAMERA__ || window.camera || null;
      let lastActiveRenderer = window.__VOXEL_RENDERER__ || window.renderer || null;
      let lastReportedVoxelCount = -1;
      let stableChecks = 0;

      // Forward uncaught scene runtime errors to parent
      window.addEventListener('error', (event) => {
        try {
          window.parent.postMessage({
            type: 'VOXEL_RENDER_ERROR',
            error: event.message || 'Scene rendering error'
          }, '*');
        } catch (_e) {}
      });

      function patchRendererPrototype(threeNamespace) {
        if (!threeNamespace || !threeNamespace.WebGLRenderer || threeNamespace.WebGLRenderer.__VOXEL_PATCHED__) {
          return;
        }
        const originalRender = threeNamespace.WebGLRenderer.prototype.render;
        threeNamespace.WebGLRenderer.prototype.render = function(scene, camera) {
          if (scene) {
            lastActiveScene = scene;
            window.__VOXEL_SCENE__ = scene;
          }
          if (camera) {
            lastActiveCamera = camera;
            window.__VOXEL_CAMERA__ = camera;
          }
          lastActiveRenderer = this;
          window.__VOXEL_RENDERER__ = this;
          return originalRender.apply(this, arguments);
        };
        threeNamespace.WebGLRenderer.__VOXEL_PATCHED__ = true;
      }

      // Patch both module THREE and any global THREE / __THREE__ instance
      patchRendererPrototype(THREE);
      if (window.THREE) patchRendererPrototype(window.THREE);
      if (window.__THREE__) patchRendererPrototype(window.__THREE__);

      function findOnWindow(predicate) {
        for (const key of Object.getOwnPropertyNames(window)) {
          try {
            const val = window[key];
            if (val && typeof val === 'object' && predicate(val)) {
              return val;
            }
          } catch (_e) {}
        }
        return null;
      }

      const getActiveScene = () => {
        if (lastActiveScene) return lastActiveScene;
        if (window.__VOXEL_SCENE__) return window.__VOXEL_SCENE__;
        if (window.scene && (window.scene.isScene || window.scene.type === 'Scene')) return window.scene;
        return findOnWindow((v) => v.isScene || v.type === 'Scene');
      };

      const getActiveCamera = () => {
        if (lastActiveCamera) return lastActiveCamera;
        if (window.__VOXEL_CAMERA__) return window.__VOXEL_CAMERA__;
        if (window.camera && window.camera.isCamera) return window.camera;
        return findOnWindow((v) => v.isCamera || v.type === 'PerspectiveCamera' || v.type === 'OrthographicCamera');
      };

      const getActiveRenderer = () => {
        if (lastActiveRenderer) return lastActiveRenderer;
        if (window.__VOXEL_RENDERER__) return window.__VOXEL_RENDERER__;
        if (window.renderer && window.renderer.domElement) return window.renderer;
        return findOnWindow((v) => v.isWebGLRenderer || (v.domElement && v.domElement.tagName === 'CANVAS'));
      };

      function isSkippedHelperOrSkybox(child) {
        if (child.isMesh && child.geometry && child.geometry.type === 'SphereGeometry') {
          if (child.geometry.parameters && child.geometry.parameters.radius > 150) return true;
        }
        return false;
      }

      function calculateVoxelCount(scene) {
        if (!scene) return 0;
        let count = 0;
        try {
          scene.traverse((child) => {
            if (!child.visible || isSkippedHelperOrSkybox(child)) return;
            if (child.isInstancedMesh) {
              count += (child.count || 0);
            } else if (child.isMesh) {
              const nameLower = (child.name || '').toLowerCase();
              const isGround = nameLower.includes('ground') || nameLower.includes('floor') || nameLower.includes('plane');
              const isPlaneGeo = child.geometry && (child.geometry.type === 'PlaneGeometry' || child.geometry.type === 'PlaneBufferGeometry');
              if (!isGround && !isPlaneGeo) {
                count += 1;
              }
            }
          });
        } catch (e) {
          console.warn('Voxel count calculation error:', e);
        }
        return count;
      }

      function reportVoxelCount(scene) {
        if (!scene) return;
        const count = calculateVoxelCount(scene);
        if (count !== lastReportedVoxelCount) {
          lastReportedVoxelCount = count;
          stableChecks = 0;
          window.parent.postMessage({
            type: 'VOXEL_COUNT_UPDATE',
            voxelCount: count
          }, '*');
        } else if (count > 0) {
          stableChecks += 1;
        }
      }

      // Poll briefly until voxel count stabilizes, then stop to avoid unnecessary traversal overhead
      let pollAttempts = 0;
      const voxelCountInterval = setInterval(() => {
        pollAttempts += 1;
        if (window.__THREE__) patchRendererPrototype(window.__THREE__);
        const scene = getActiveScene();
        if (scene) {
          reportVoxelCount(scene);
          if (stableChecks >= 3) {
            clearInterval(voxelCountInterval);
          }
        }
        if (pollAttempts >= 25) {
          clearInterval(voxelCountInterval);
        }
      }, 800);

      async function loadExporter(fileName) {
        try {
          return await import('three/addons/exporters/' + fileName);
        } catch (_err) {
          return await import(FALLBACK_EXPORTERS_BASE + fileName);
        }
      }

      function createColoredGeometry(baseGeo, color, disposableGeometries) {
        const cloned = baseGeo.clone();
        const posAttr = cloned.getAttribute('position');
        if (posAttr && color) {
          const colors = new Float32Array(posAttr.count * 3);
          for (let i = 0; i < posAttr.count; i++) {
            const idx = i * 3;
            colors[idx] = color.r;
            colors[idx + 1] = color.g;
            colors[idx + 2] = color.b;
          }
          cloned.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        disposableGeometries.push(cloned);
        return cloned;
      }

      const processExport = async (format, retriesLeft = 10) => {
        const scene = getActiveScene();

        if (!scene) {
          if (retriesLeft > 0) {
            setTimeout(() => processExport(format, retriesLeft - 1), 400);
            return;
          }
          window.parent.postMessage({
            type: 'EXPORT_3D_RESPONSE',
            success: false,
            error: 'No active 3D scene found to export. Please wait for the scene to render.'
          }, '*');
          return;
        }

        const disposableGeometries = [];
        const disposableMaterials = [];

        try {
          scene.updateMatrixWorld(true);

          const exportGroup = new THREE.Group();
          exportGroup.name = 'Voxel_Model';

          // Caches avoid cloning thousands of duplicate geometries and materials for InstancedMesh
          const materialCache = new Map();
          const plyGeometryCache = new Map();
          const needsVertexColors = (format === 'ply');

          const getCachedMaterial = (baseMat, color) => {
            if (!color || !baseMat || !baseMat.color) return baseMat;
            const key = (baseMat.uuid || 'm') + '_' + color.getHexString();
            let cached = materialCache.get(key);
            if (!cached) {
              cached = baseMat.clone();
              cached.color.copy(color);
              materialCache.set(key, cached);
              disposableMaterials.push(cached);
            }
            return cached;
          };

          const getCachedPlyGeo = (baseGeo, color) => {
            const key = (baseGeo.uuid || 'g') + '_' + (color ? color.getHexString() : 'base');
            let cached = plyGeometryCache.get(key);
            if (!cached) {
              cached = createColoredGeometry(baseGeo, color, disposableGeometries);
              plyGeometryCache.set(key, cached);
            }
            return cached;
          };

          const instanceMatrix = new THREE.Matrix4();
          const instanceColor = new THREE.Color();

          scene.traverse((child) => {
            if (!child.visible || isSkippedHelperOrSkybox(child)) return;

            if (child.isInstancedMesh) {
              const count = child.count || 0;
              const baseGeo = child.geometry;
              const baseMat = Array.isArray(child.material) ? child.material[0] : child.material;
              const hasInstanceColor = !!child.instanceColor;

              for (let i = 0; i < count; i++) {
                child.getMatrixAt(i, instanceMatrix);
                instanceMatrix.premultiply(child.matrixWorld);

                let meshMat = baseMat;
                let resolvedColor = baseMat && baseMat.color ? baseMat.color : null;

                if (hasInstanceColor) {
                  child.getColorAt(i, instanceColor);
                  resolvedColor = instanceColor;
                  meshMat = getCachedMaterial(baseMat, instanceColor);
                }

                const meshGeo = needsVertexColors && resolvedColor && !baseGeo.getAttribute('color')
                  ? getCachedPlyGeo(baseGeo, resolvedColor)
                  : baseGeo;

                const mesh = new THREE.Mesh(meshGeo, meshMat);
                mesh.applyMatrix4(instanceMatrix);
                exportGroup.add(mesh);
              }
            } else if (child.isMesh && !child.isInstancedMesh) {
              const baseMat = Array.isArray(child.material) ? child.material[0] : child.material;
              const resolvedColor = baseMat && baseMat.color ? baseMat.color : null;

              const meshGeo = needsVertexColors && resolvedColor && !child.geometry.getAttribute('color')
                ? getCachedPlyGeo(child.geometry, resolvedColor)
                : child.geometry;

              const mesh = new THREE.Mesh(meshGeo, child.material);
              mesh.applyMatrix4(child.matrixWorld);
              exportGroup.add(mesh);
            }
          });

          exportGroup.updateMatrixWorld(true);

          if (exportGroup.children.length === 0) {
            throw new Error('No visible 3D meshes found in the scene.');
          }

          let fileData = null;
          let mimeType = 'text/plain';
          let ext = format;
          let isBinary = false;

          if (format === 'glb' || format === 'gltf') {
            const { GLTFExporter } = await loadExporter('GLTFExporter.js');
            const exporter = new GLTFExporter();
            const isGlb = (format === 'glb');

            fileData = await new Promise((resolve, reject) => {
              exporter.parse(
                exportGroup,
                (result) => resolve(result),
                (error) => reject(error),
                { binary: isGlb }
              );
            });

            if (isGlb) {
              mimeType = 'model/gltf-binary';
              ext = 'glb';
              isBinary = true;
            } else {
              fileData = typeof fileData === 'string' ? fileData : JSON.stringify(fileData, null, 2);
              mimeType = 'application/json';
              ext = 'gltf';
            }
          } else if (format === 'obj') {
            const { OBJExporter } = await loadExporter('OBJExporter.js');
            const exporter = new OBJExporter();
            fileData = exporter.parse(exportGroup);
            mimeType = 'text/plain';
            ext = 'obj';
          } else if (format === 'ply') {
            const { PLYExporter } = await loadExporter('PLYExporter.js');
            const exporter = new PLYExporter();

            fileData = await new Promise((resolve, reject) => {
              try {
                const res = exporter.parse(
                  exportGroup,
                  (out) => resolve(out),
                  { binary: true }
                );
                if (res) resolve(res);
              } catch (e) {
                reject(e);
              }
            });
            mimeType = 'application/octet-stream';
            ext = 'ply';
            isBinary = true;
          } else if (format === 'stl') {
            const { STLExporter } = await loadExporter('STLExporter.js');
            const exporter = new STLExporter();
            fileData = exporter.parse(exportGroup, { binary: true });
            mimeType = 'model/stl';
            ext = 'stl';
            isBinary = true;
          } else if (format === 'json') {
            const jsonObject = exportGroup.toJSON();
            fileData = JSON.stringify(jsonObject, null, 2);
            mimeType = 'application/json';
            ext = 'json';
            isBinary = false;
          } else {
            throw new Error('Unsupported format: ' + format);
          }

          let rawArrayBuffer = null;
          let textContent = null;

          if (isBinary && fileData) {
            if (fileData instanceof ArrayBuffer) {
              rawArrayBuffer = fileData;
            } else if (ArrayBuffer.isView(fileData)) {
              rawArrayBuffer = fileData.buffer.slice(fileData.byteOffset, fileData.byteOffset + fileData.byteLength);
            } else if (typeof fileData === 'string') {
              textContent = fileData;
              isBinary = false;
            }
          } else {
            textContent = typeof fileData === 'string' ? fileData : JSON.stringify(fileData, null, 2);
          }

          const payload = {
            type: 'EXPORT_3D_RESPONSE',
            success: true,
            format: ext,
            arrayBuffer: rawArrayBuffer,
            dataText: textContent,
            mimeType: mimeType,
            isBinary: isBinary,
            filename: 'voxel-model-' + Date.now() + '.' + ext
          };

          if (rawArrayBuffer instanceof ArrayBuffer) {
            window.parent.postMessage(payload, '*', [rawArrayBuffer]);
          } else {
            window.parent.postMessage(payload, '*');
          }

        } catch (err) {
          console.error('Failed to export 3D format:', err);
          window.parent.postMessage({
            type: 'EXPORT_3D_RESPONSE',
            success: false,
            error: err instanceof Error ? err.message : String(err)
          }, '*');
        } finally {
          for (const geo of disposableGeometries) {
            try { geo.dispose(); } catch (_e) {}
          }
          for (const mat of disposableMaterials) {
            try { mat.dispose(); } catch (_e) {}
          }
        }
      };

      window.addEventListener('message', (event) => {
        if (!event.data || typeof event.data !== 'object') return;

        if (event.data.type === 'EXPORT_3D_REQUEST') {
          const format = String(event.data.format || 'glb').toLowerCase();
          processExport(format);
        } else if (event.data.type === 'CAPTURE_SCREENSHOT_REQUEST') {
          try {
            const renderer = getActiveRenderer();
            const scene = getActiveScene();
            const camera = getActiveCamera();

            if (renderer && scene && camera) {
              renderer.render(scene, camera);
              const dataUrl = renderer.domElement.toDataURL('image/png');
              window.parent.postMessage({
                type: 'CAPTURE_SCREENSHOT_RESPONSE',
                success: true,
                dataUrl: dataUrl
              }, '*');
              return;
            }

            const canvas = document.querySelector('canvas');
            if (canvas) {
              const dataUrl = canvas.toDataURL('image/png');
              window.parent.postMessage({
                type: 'CAPTURE_SCREENSHOT_RESPONSE',
                success: true,
                dataUrl: dataUrl
              }, '*');
              return;
            }

            throw new Error('Could not find canvas or 3D renderer for screenshot.');
          } catch (err) {
            console.error('Screenshot failed:', err);
            window.parent.postMessage({
              type: 'CAPTURE_SCREENSHOT_RESPONSE',
              success: false,
              error: err instanceof Error ? err.message : String(err)
            }, '*');
          }
        }
      });
    </script>
  `;

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${exporterScript}</body>`);
  }
  return html + exporterScript;
};
