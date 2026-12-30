/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { clearCachedAccessToken, googleSignIn } from '../auth';
import type { ExportedFile } from '../types';

async function performUpload(file: ExportedFile, accessToken: string): Promise<Response> {
  // 1. Create file metadata
  const metadataRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: file.filename,
      mimeType: file.mimeType,
    }),
  });

  if (!metadataRes.ok) {
    return metadataRes;
  }

  const fileMeta = await metadataRes.json();

  // 2. Upload file content
  return fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileMeta.id)}?uploadType=media`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': file.mimeType,
      },
      body: file.blob,
    }
  );
}

/**
 * Uploads an exported file to Google Drive, reusing a cached OAuth token when valid
 * and automatically refreshing once on HTTP 401.
 */
export const uploadFileToDrive = async (file: ExportedFile): Promise<void> => {
  let authResult = await googleSignIn(false);
  if (!authResult) {
    throw new Error('Google sign-in did not return credentials.');
  }

  let res = await performUpload(file, authResult.accessToken);

  // If cached token expired server-side, clear it and re-authenticate once
  if (res.status === 401) {
    clearCachedAccessToken();
    authResult = await googleSignIn(true);
    if (!authResult) {
      throw new Error('Google sign-in did not return credentials.');
    }
    res = await performUpload(file, authResult.accessToken);
  }

  if (!res.ok) {
    throw new Error(`Google Drive upload failed (HTTP ${res.status}).`);
  }
};
