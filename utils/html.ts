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
  // Matches <!DOCTYPE html>...</html> or <html>...</html>, case insensitive, spanning multiple lines
  const htmlMatch = text.match(/(<!DOCTYPE html>|<html)[\s\S]*?<\/html>/i);
  if (htmlMatch) {
    return htmlMatch[0];
  }

  // 2. Fallback: Try to extract content from markdown code blocks if specific HTML tags weren't found
  const codeBlockMatch = text.match(/```(?:html)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }

  // 3. Return raw text if no structure is found (trim whitespace)
  return text.trim();
};

/**
 * Injects CSS into the HTML to hide common text elements (like loading screens,
 * info overlays, instructions)
 */
export const hideBodyText = (html: string): string => {
  const cssToInject = `
    <style>
      /* Hides common overlay IDs and classes used in Three.js examples and generated code */
      #info, #loading, #ui, #instructions, .label, .overlay, #description {
        display: none !important;
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
      /* Ensure the body doesn't show selected text cursor interaction outside canvas */
      body {
        user-select: none !important;
      }
    </style>
  `;

  // Inject before closing head if possible, otherwise before closing body, or append
  if (html.toLowerCase().includes('</head>')) {
    return html.replace(/<\/head>/i, `${cssToInject}</head>`);
  }
  if (html.toLowerCase().includes('</body>')) {
    return html.replace(/<\/body>/i, `${cssToInject}</body>`);
  }
  return html + cssToInject;
};

/**
 * Three.js scenes are often too zoomed out
 * Zooms the camera in by modifying the camera.position.set() call in the Three.js code.
 * This brings the camera closer to the center (0,0,0) by the specified factor.
 */
export const zoomCamera = (html: string, zoomFactor: number = 0.8): string => {
  // Regex to find camera.position.set(x, y, z)
  // It handles integer, float, and whitespace
  const regex = /camera\.position\.set\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)/g;

  return html.replace(regex, (match, x, y, z) => {
    const newX = parseFloat(x) * zoomFactor;
    const newY = parseFloat(y) * zoomFactor;
    const newZ = parseFloat(z) * zoomFactor;
    return `camera.position.set(${newX}, ${newY}, ${newZ})`;
  });
};

/**
 * Injects a 3D exporter script into the HTML page so that Three.js scenes
 * can be exported to standard 3D formats (GLB, OBJ, PLY, STL, GLTF).
 */
export const inject3DExporter = (html: string): string => {
  // Ensure preserveDrawingBuffer is true so screenshots work
  html = html.replace(/new\s+(?:THREE\.)?WebGLRenderer\s*\(\s*\{/g, '$& preserveDrawingBuffer: true, ');
  // Handle case where WebGLRenderer has no config object
  html = html.replace(/new\s+(?:THREE\.)?WebGLRenderer\s*\(\s*\)/g, 'new THREE.WebGLRenderer({ preserveDrawingBuffer: true })');

  // Hack to ensure the scene is exposed on window for older generated code
  html = html.replace(/new\s+(?:THREE\.)?Scene\s*\([^)]*\)/g, '(window.__VOXEL_SCENE__ = $&)');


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
  if (!html.includes('type="importmap"')) {
    if (html.toLowerCase().includes('</head>')) {
      html = html.replace(/<\/head>/i, `${importMap}</head>`);
    } else {
      html = importMap + html;
    }
  }

  const exporterScript = `
    <script type="module">
      import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

      let lastActiveScene = window.__VOXEL_SCENE__ || window.scene || null;
      let countReportTimer = null;

      function reportVoxelCount(scene) {
        if (!scene) return;
        let count = 0;
        try {
          scene.traverse((child) => {
            if (!child.visible) return;
            if (child.isMesh && child.geometry && child.geometry.type === 'SphereGeometry') {
              if (child.geometry.parameters && child.geometry.parameters.radius > 150) return;
            }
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
          window.parent.postMessage({
            type: 'VOXEL_COUNT_UPDATE',
            voxelCount: count
          }, '*');
        } catch (e) {
          console.warn('Voxel count calculation error:', e);
        }
      }

      // Intercept WebGLRenderer.prototype.render to capture the active scene automatically
      if (THREE && THREE.WebGLRenderer) {
        const originalRender = THREE.WebGLRenderer.prototype.render;
        THREE.WebGLRenderer.prototype.render = function(scene, camera) {
          if (scene) {
            lastActiveScene = scene;
            window.__VOXEL_SCENE__ = scene;
          }
          return originalRender.apply(this, arguments);
        };
      }

      // Poll for the scene and report voxel count periodically
      setInterval(() => {
        let scene = lastActiveScene || window.__VOXEL_SCENE__ || window.scene;
        if (!scene) {
          for (const key of Object.getOwnPropertyNames(window)) {
            try {
              if (window[key] && (window[key].isScene || window[key].type === 'Scene')) {
                scene = window[key];
                break;
              }
            } catch(e) {}
          }
        }
        if (scene) {
          reportVoxelCount(scene);
        }
      }, 2000);

      const processExport = async (format, retriesLeft = 10) => {
        let scene = lastActiveScene || window.__VOXEL_SCENE__ || window.scene;

        console.log("EXPORTER DEBUG:", {
          lastActiveScene: !!lastActiveScene,
          __VOXEL_SCENE__: !!window.__VOXEL_SCENE__,
          windowScene: !!window.scene,
          retriesLeft
        });

        if (!scene) {
          for (const key of Object.getOwnPropertyNames(window)) {
            try {
              if (window[key] && (window[key].isScene || window[key].type === 'Scene')) {
                scene = window[key];
                break;
              }
            } catch(e) {}
          }
        }

        if (!scene) {
          if (retriesLeft > 0) {
            console.log("Scene not found, retrying in 500ms...");
            setTimeout(() => processExport(format, retriesLeft - 1), 500);
            return;
          }
          window.parent.postMessage({
            type: 'EXPORT_3D_RESPONSE',
            success: false,
            error: 'No active 3D scene found to export. Please wait for the scene to render.'
          }, '*');
          return;
        }

        try {
          // Construct an export group containing all visible meshes with resolved instancing and colors
          const exportGroup = new THREE.Group();
          exportGroup.name = 'Voxel_Model';

          scene.traverse((child) => {
            if (!child.visible) return;

            // Skip giant skyboxes, sky spheres or light helpers
            if (child.isMesh && child.geometry && child.geometry.type === 'SphereGeometry') {
              if (child.geometry.parameters && child.geometry.parameters.radius > 150) return;
            }

            if (child.isInstancedMesh) {
              if (format === 'glb' || format === 'gltf') {
                const instMesh = new THREE.InstancedMesh(child.geometry, child.material, child.count);
                instMesh.instanceMatrix = child.instanceMatrix.clone();
                if (child.instanceColor) instMesh.instanceColor = child.instanceColor.clone();
                child.matrixWorld.decompose(instMesh.position, instMesh.quaternion, instMesh.scale);
                exportGroup.add(instMesh);
              } else {
                const count = child.count;
                const baseGeo = child.geometry;
                const material = child.material;
                const matrix = new THREE.Matrix4();
                const color = new THREE.Color();
                const hasInstanceColor = !!child.instanceColor;

                for (let i = 0; i < count; i++) {
                  child.getMatrixAt(i, matrix);
                  matrix.premultiply(child.matrixWorld);
                  let mat = Array.isArray(material) ? material[0] : material;
                  if (hasInstanceColor) {
                    child.getColorAt(i, color);
                    mat = mat.clone();
                    mat.color.copy(color);
                  }
                  const mesh = new THREE.Mesh(baseGeo, mat);
                  mesh.applyMatrix4(matrix);
                  exportGroup.add(mesh);
                }
              }
            } else if (child.isMesh && !child.isInstancedMesh) {
              const meshGeo = child.geometry.clone();
              const meshMat = Array.isArray(child.material) 
                ? child.material.map(m => m.clone()) 
                : child.material.clone();

              const mesh = new THREE.Mesh(meshGeo, meshMat);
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
            const { GLTFExporter } = await import('https://unpkg.com/three@0.160.0/examples/jsm/exporters/GLTFExporter.js');
            const exporter = new GLTFExporter();
            
            const isGlb = (format === 'glb');
            const options = { binary: isGlb };

            fileData = await new Promise((resolve, reject) => {
              exporter.parse(
                exportGroup,
                (result) => resolve(result),
                (error) => reject(error),
                options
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
            const { OBJExporter } = await import('https://unpkg.com/three@0.160.0/examples/jsm/exporters/OBJExporter.js');
            const exporter = new OBJExporter();
            fileData = exporter.parse(exportGroup);
            mimeType = 'text/plain';
            ext = 'obj';
          } else if (format === 'ply') {
            const { PLYExporter } = await import('https://unpkg.com/three@0.160.0/examples/jsm/exporters/PLYExporter.js');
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
            const { STLExporter } = await import('https://unpkg.com/three@0.160.0/examples/jsm/exporters/STLExporter.js');
            const exporter = new STLExporter();
            fileData = exporter.parse(exportGroup, { binary: true });
            mimeType = 'model/stl';
            ext = 'stl';
            isBinary = true;
          } else {
            throw new Error('Unsupported format: ' + format);
          }

          let rawArrayBuffer = null;
          let textContent = null;

          if (isBinary && fileData) {
            if (fileData instanceof ArrayBuffer) {
              rawArrayBuffer = fileData;
            } else if (fileData && fileData.buffer instanceof ArrayBuffer) {
              rawArrayBuffer = fileData.buffer.slice(fileData.byteOffset, fileData.byteOffset + fileData.byteLength);
            } else if (fileData instanceof Uint8Array) {
              rawArrayBuffer = fileData.buffer.slice(fileData.byteOffset, fileData.byteOffset + fileData.byteLength);
            } else if (typeof fileData === 'string') {
              textContent = fileData;
              isBinary = false;
            }
          } else {
            textContent = typeof fileData === 'string' ? fileData : JSON.stringify(fileData, null, 2);
          }

          window.parent.postMessage({
            type: 'EXPORT_3D_RESPONSE',
            success: true,
            format: ext,
            arrayBuffer: rawArrayBuffer,
            dataText: textContent,
            mimeType: mimeType,
            isBinary: isBinary,
            filename: 'voxel-model-' + Date.now() + '.' + ext
          }, '*');

        } catch (err) {
          console.error('Failed to export 3D format:', err);
          window.parent.postMessage({
            type: 'EXPORT_3D_RESPONSE',
            success: false,
            error: err instanceof Error ? err.message : String(err)
          }, '*');
        }
      };

      window.addEventListener('message', async (event) => {
        if (!event.data) return;
        if (event.data.type === 'EXPORT_3D_REQUEST') {
          const format = (event.data.format || 'glb').toLowerCase();
          processExport(format);
        } else if (event.data.type === 'CAPTURE_SCREENSHOT_REQUEST') {
          try {
            // Find renderer
            let renderer = null;
            let scene = lastActiveScene || window.__VOXEL_SCENE__ || window.scene;
            let camera = null;
            
            for (const key of Object.getOwnPropertyNames(window)) {
              try {
                if (window[key]) {
                  if (window[key].isWebGLRenderer || (window[key].domElement && window[key].domElement.tagName === 'CANVAS')) {
                    renderer = window[key];
                  }
                  if (window[key].isScene || window[key].type === 'Scene') {
                    scene = window[key];
                  }
                  if (window[key].isCamera || window[key].type === 'PerspectiveCamera' || window[key].type === 'OrthographicCamera') {
                    camera = window[key];
                  }
                }
              } catch(e) {}
            }

            if (!renderer && document.querySelector('canvas')) {
               // We might not have the renderer variable exposed, we can try to grab the canvas directly if preserveDrawingBuffer is true.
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
            }

            if (!renderer || !scene || !camera) {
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
               throw new Error("Could not find renderer, scene, or camera for screenshot.");
            }
            
            renderer.render(scene, camera);
            const dataUrl = renderer.domElement.toDataURL('image/png');
            
            window.parent.postMessage({
              type: 'CAPTURE_SCREENSHOT_RESPONSE',
              success: true,
              dataUrl: dataUrl
            }, '*');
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

  if (html.toLowerCase().includes('</body>')) {
    return html.replace(/<\/body>/i, `${exporterScript}</body>`);
  }
  return html + exporterScript;
};
