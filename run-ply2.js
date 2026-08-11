import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  
  await page.goto('about:blank');
  await page.setContent(`
    <!DOCTYPE html>
    <script type="importmap">
      {
        "imports": {
          "three": "https://unpkg.com/three@0.160.0/build/three.module.js"
        }
      }
    </script>
    <script type="module">
      import * as THREE from 'three';
      import { PLYExporter } from 'https://unpkg.com/three@0.160.0/examples/jsm/exporters/PLYExporter.js';
      
      try {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
        const group = new THREE.Group();
        group.add(mesh);
        
        const exporter = new PLYExporter();
        const res = exporter.parse(group, (out) => {
          console.log("onDone called");
        }, { binary: true });
        console.log("Returned:", res ? "yes" : "no", res ? res.constructor.name : "");
      } catch (err) {
        console.error("ERROR:", err.message);
      }
    </script>
  `);
  
  await new Promise(r => setTimeout(r, 2000));
  await browser.close();
})();
