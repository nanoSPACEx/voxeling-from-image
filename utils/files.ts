/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ExportedFile } from '../types';

/**
 * Downscales large uploaded images on an offscreen canvas to reduce memory footprint
 * and speed up network transfer to the server.
 */
export const resizeImageIfNeeded = (file: File, maxDimension: number = 1200): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width <= maxDimension && height <= maxDimension) {
          resolve(src);
          return;
        }

        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outputMime, 0.92));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
};

/**
 * Converts a base64 data URL into a Blob.
 */
export const dataUrlToBlob = (dataUrl: string): { blob: Blob; mime: string } => {
  const parts = dataUrl.split(',');
  if (parts.length < 2) {
    throw new Error('Invalid image data URL.');
  }
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binaryString = atob(parts[1]);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
};

/**
 * Ensures an image source (either a data URL or remote HTTP URL) is converted to a base64 data URL.
 */
export const ensureImageDataUrl = async (imageSource: string): Promise<string> => {
  if (imageSource.startsWith('data:')) {
    return imageSource;
  }
  const response = await fetch(imageSource);
  if (!response.ok) {
    throw new Error('Failed to load source image for voxelization.');
  }
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result as string);
    reader.onerror = () => reject(new Error('Failed to encode source image.'));
    reader.readAsDataURL(blob);
  });
};

/**
 * Triggers a clean client-side file download without opening blank tabs.
 */
export const triggerFileDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(url);
  }, 4000);
};

/**
 * Prompts the native OS Save File Picker when available, falling back to direct download.
 */
export const saveWithFolderPicker = async (file: ExportedFile): Promise<boolean> => {
  if (!file) return false;

  if ('showSaveFilePicker' in window) {
    try {
      const handle = await (window as unknown as {
        showSaveFilePicker: (opts: unknown) => Promise<{
          createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }).showSaveFilePicker({
        suggestedName: file.filename,
        types: [
          {
            description: `${file.format.toUpperCase()} File`,
            accept: {
              [file.mimeType]: ['.' + file.format],
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(file.blob);
      await writable.close();
      return true;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return false;
      }
      console.warn('Folder picker restricted in iframe context, falling back to direct download:', err);
    }
  }

  triggerFileDownload(file.blob, file.filename);
  return false;
};
