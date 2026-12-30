/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AppStatus = 'idle' | 'generating_image' | 'generating_voxels' | 'error';

export type DriveUploadStatus = 'idle' | 'success' | 'error';

export interface Example {
  img: string;
  html: string;
}

export interface UserContent {
  image: string;
  voxel: string | null;
  prompt: string;
}

export interface ExportedFile {
  filename: string;
  mimeType: string;
  format: string;
  blob: Blob;
  blobUrl: string;
}

export interface ExportFormatOption {
  ext: string;
  name: string;
  tag: string;
  desc: string;
}

export const ASPECT_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16'] as const;

export const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export const SAMPLE_PROMPTS = [
  'A tree house under the sea',
  'A cyberpunk street food stall',
  'An ancient temple floating in the sky',
  'A cozy winter cabin with smoke',
  'A futuristic mars rover',
  'A dragon guarding gold',
] as const;

export const EXAMPLES: Example[] = [
  {
    img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example1.png',
    html: '/examples/example1.html',
  },
  {
    img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example2.png',
    html: '/examples/example2.html',
  },
  {
    img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example3.png',
    html: '/examples/example3.html',
  },
];

export const EXPORT_FORMATS: ExportFormatOption[] = [
  {
    ext: 'glb',
    name: 'GLB (.glb)',
    tag: 'Recommended',
    desc: 'Binary glTF format with full materials, colors, and universal 3D support (Blender, Unity, Unreal, Web).',
  },
  {
    ext: 'json',
    name: 'Three.js JSON (.json)',
    tag: 'JSON',
    desc: 'Standard Three.js Object/Scene JSON format. Perfect for web apps, Three.js loaders, and custom JSON parsers.',
  },
  {
    ext: 'gltf',
    name: 'glTF JSON (.gltf)',
    tag: 'glTF JSON',
    desc: 'Text-based glTF scene description file with embedded materials, geometry, and JSON buffers.',
  },
  {
    ext: 'obj',
    name: 'Wavefront OBJ (.obj)',
    tag: 'Universal',
    desc: 'Standard 3D geometry mesh. Widely compatible with Blender, Maya, CAD, and 3D modeling tools.',
  },
  {
    ext: 'ply',
    name: 'Polygon PLY (.ply)',
    tag: 'Point Cloud',
    desc: 'Binary PLY format with per-vertex RGB colors. Great for 3D scanning, point clouds, and mesh viewers.',
  },
  {
    ext: 'stl',
    name: 'StereoLithography (.stl)',
    tag: '3D Printing',
    desc: 'Binary STL geometry file. Ready for 3D printing slicers (Cura, PrusaSlicer, Bambu Studio).',
  },
  {
    ext: 'png',
    name: 'Screenshot (.png)',
    tag: 'Image',
    desc: 'Capture a high-quality 2D image of the current 3D viewport.',
  },
];
