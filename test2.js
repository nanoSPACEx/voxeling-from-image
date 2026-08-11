import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
const matrix = new THREE.Matrix4().makeTranslation(10, 20, 30);
mesh.applyMatrix4(matrix);

console.log('Position after applyMatrix4:', mesh.position.x, mesh.position.y, mesh.position.z);
console.log('matrixWorld before update:', mesh.matrixWorld.elements[12], mesh.matrixWorld.elements[13], mesh.matrixWorld.elements[14]);

mesh.updateMatrixWorld(true);
console.log('matrixWorld after update:', mesh.matrixWorld.elements[12], mesh.matrixWorld.elements[13], mesh.matrixWorld.elements[14]);
