import * as THREE from 'three';

const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
const matrix = new THREE.Matrix4().makeTranslation(10, 20, 30);
mesh.applyMatrix4(matrix);

console.log(mesh.position);
console.log(mesh.matrixWorld.elements);

mesh.updateMatrixWorld(true);
console.log(mesh.position);
console.log(mesh.matrixWorld.elements);

