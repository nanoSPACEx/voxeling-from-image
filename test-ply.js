import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';
import { PLYExporter } from 'https://unpkg.com/three@0.160.0/examples/jsm/exporters/PLYExporter.js';

const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
const exporter = new PLYExporter();
const res = exporter.parse(mesh, (out) => console.log('callback called'), { binary: true });
console.log('Returned:', res ? 'yes' : 'no');
