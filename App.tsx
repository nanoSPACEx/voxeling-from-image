/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  generateImage,
  generateVoxelScene,
  IMAGE_SYSTEM_PROMPT,
  VOXEL_PROMPT,
} from './services/gemini';
import { uploadFileToDrive } from './services/drive';
import { extractHtmlFromText, hideBodyText, zoomCamera, inject3DExporter } from './utils/html';
import {
  dataUrlToBlob,
  ensureImageDataUrl,
  resizeImageIfNeeded,
  saveWithFolderPicker,
  triggerFileDownload,
} from './utils/files';
import {
  ALLOWED_MIME_TYPES,
  type AppStatus,
  type DriveUploadStatus,
  type Example,
  type ExportedFile,
  type UserContent,
} from './types';
import { TileSelector } from './components/TileSelector';
import { GeneratorPanel } from './components/GeneratorPanel';
import { SceneViewer } from './components/SceneViewer';
import { ExportModal } from './components/ExportModal';

const EXPORT_TIMEOUT_MS = 30_000;

const App: React.FC = () => {
  const [prompt, setPrompt] = useState('');

  // Main View State
  const [imageData, setImageData] = useState<string | null>(null);
  const [voxelCode, setVoxelCode] = useState<string | null>(null);

  // User Content Persistence
  const [userContent, setUserContent] = useState<UserContent | null>(null);

  // Navigation State
  const [selectedTile, setSelectedTile] = useState<number | 'user' | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);

  const [status, setStatus] = useState<AppStatus>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [useOptimization, setUseOptimization] = useState(true);
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [viewMode, setViewMode] = useState<'image' | 'voxel'>('image');

  // Streaming Thoughts State
  const [thinkingText, setThinkingText] = useState<string | null>(null);
  const [isViewerVisible, setIsViewerVisible] = useState(true);

  // 3D Export States
  const [isExporting3D, setIsExporting3D] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [voxelCount, setVoxelCount] = useState<number | null>(null);
  const [exportedFile, setExportedFile] = useState<ExportedFile | null>(null);
  const [isUploadingToDrive, setIsUploadingToDrive] = useState(false);
  const [driveUploadStatus, setDriveUploadStatus] = useState<DriveUploadStatus>('idle');

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const exampleCacheRef = useRef<Map<number, { html: string; img: string }>>(new Map());
  const exampleLoadIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const exportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearExportTimeout = useCallback(() => {
    if (exportTimeoutRef.current !== null) {
      clearTimeout(exportTimeoutRef.current);
      exportTimeoutRef.current = null;
    }
  }, []);

  const cleanupActiveBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  const resetExportedFile = useCallback(() => {
    cleanupActiveBlobUrl();
    setExportedFile(null);
    setDriveUploadStatus('idle');
  }, [cleanupActiveBlobUrl]);

  const closeExportModal = useCallback(() => {
    clearExportTimeout();
    setIsExporting3D(false);
    setExportingFormat(null);
    setShowExportModal(false);
    resetExportedFile();
  }, [clearExportTimeout, resetExportedFile]);

  // Cleanup blob URLs, pending timers, and in-flight requests on unmount
  useEffect(() => {
    return () => {
      cleanupActiveBlobUrl();
      clearExportTimeout();
      abortControllerRef.current?.abort();
    };
  }, [cleanupActiveBlobUrl, clearExportTimeout]);

  // Reset voxel counter whenever a different voxel scene is loaded
  useEffect(() => {
    setVoxelCount(null);
  }, [voxelCode]);

  const handleSaveToDrive = useCallback(async () => {
    if (!exportedFile) return;
    setIsUploadingToDrive(true);
    setDriveUploadStatus('idle');
    try {
      await uploadFileToDrive(exportedFile);
      setDriveUploadStatus('success');
    } catch (err: unknown) {
      if ((err as { code?: string })?.code !== 'auth/popup-closed-by-user') {
        console.error('Error uploading to Google Drive:', err);
        setDriveUploadStatus('error');
      }
    } finally {
      setIsUploadingToDrive(false);
    }
  }, [exportedFile]);

  // Handle 3D Export Response & Voxel Count Messages from the active scene iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (!iframeRef.current?.contentWindow || event.source !== iframeRef.current.contentWindow) {
        return;
      }

      if (event.data.type === 'VOXEL_COUNT_UPDATE') {
        if (typeof event.data.voxelCount === 'number') {
          setVoxelCount(event.data.voxelCount);
        }
        return;
      }

      if (event.data.type === 'VOXEL_RENDER_ERROR') {
        console.warn('Voxel iframe render warning:', event.data.error);
        return;
      }

      if (event.data.type === 'EXPORT_3D_RESPONSE') {
        clearExportTimeout();
        setIsExporting3D(false);
        setExportingFormat(null);

        if (event.data.success) {
          const { arrayBuffer, dataText, mimeType, filename, format } = event.data;
          let blob: Blob;

          if (
            arrayBuffer &&
            (arrayBuffer instanceof ArrayBuffer || arrayBuffer.byteLength !== undefined)
          ) {
            blob = new Blob([arrayBuffer], { type: mimeType || 'application/octet-stream' });
          } else if (typeof dataText === 'string') {
            blob = new Blob([dataText], { type: mimeType || 'text/plain' });
          } else {
            blob = new Blob([''], { type: mimeType || 'application/octet-stream' });
          }

          const fileFormat = format || 'glb';
          const finalFilename = filename || `voxel-model-${Date.now()}.${fileFormat}`;

          cleanupActiveBlobUrl();
          const newBlobUrl = URL.createObjectURL(blob);
          activeBlobUrlRef.current = newBlobUrl;

          setDriveUploadStatus('idle');
          setExportedFile({
            filename: finalFilename,
            mimeType: mimeType || 'application/octet-stream',
            format: fileFormat,
            blob,
            blobUrl: newBlobUrl,
          });
          triggerFileDownload(blob, finalFilename);
        } else {
          setErrorMsg(event.data.error || 'Failed to export 3D model format.');
        }
        return;
      }

      if (event.data.type === 'CAPTURE_SCREENSHOT_RESPONSE') {
        clearExportTimeout();
        setIsExporting3D(false);
        setExportingFormat(null);

        if (event.data.success && typeof event.data.dataUrl === 'string') {
          try {
            const { blob, mime } = dataUrlToBlob(event.data.dataUrl);
            const filename = `voxel-screenshot-${Date.now()}.png`;

            cleanupActiveBlobUrl();
            const newBlobUrl = URL.createObjectURL(blob);
            activeBlobUrlRef.current = newBlobUrl;

            setDriveUploadStatus('idle');
            setExportedFile({
              filename,
              mimeType: mime,
              format: 'png',
              blob,
              blobUrl: newBlobUrl,
            });
            triggerFileDownload(blob, filename);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to decode screenshot.');
          }
        } else {
          setErrorMsg(event.data.error || 'Failed to capture screenshot.');
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [cleanupActiveBlobUrl, clearExportTimeout]);

  const handleError = useCallback((err: unknown) => {
    if ((err as { name?: string })?.name === 'AbortError') {
      setStatus('idle');
      setThinkingText(null);
      return;
    }
    setStatus('error');
    setErrorMsg(err instanceof Error ? err.message : 'An unexpected error occurred.');
    console.error(err);
  }, []);

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStatus('idle');
    setThinkingText(null);
  }, []);

  const handleImageGenerate = useCallback(async () => {
    if (!prompt.trim()) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('generating_image');
    setErrorMsg('');
    setImageData(null);
    setVoxelCode(null);
    setThinkingText(null);
    setViewMode('image');
    setIsViewerVisible(true);

    try {
      const imageUrl = await generateImage(
        prompt,
        aspectRatio,
        useOptimization,
        controller.signal
      );

      setUserContent({
        image: imageUrl,
        voxel: null,
        prompt,
      });

      setImageData(imageUrl);
      setVoxelCode(null);
      setSelectedTile('user');
      setStatus('idle');
      setShowGenerator(false);
    } catch (err) {
      handleError(err);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [aspectRatio, handleError, prompt, useOptimization]);

  const processFile = useCallback(
    async (file: File) => {
      if (!ALLOWED_MIME_TYPES.includes(file.type as (typeof ALLOWED_MIME_TYPES)[number])) {
        handleError(
          new Error('Invalid file type. Please upload PNG, JPEG, WEBP, HEIC, or HEIF.')
        );
        return;
      }

      try {
        const optimizedDataUrl = await resizeImageIfNeeded(file);

        setUserContent({
          image: optimizedDataUrl,
          voxel: null,
          prompt: '',
        });

        setImageData(optimizedDataUrl);
        setVoxelCode(null);
        setViewMode('image');
        setStatus('idle');
        setErrorMsg('');
        setSelectedTile('user');
        setShowGenerator(false);
        setIsViewerVisible(true);
      } catch {
        handleError(new Error('Failed to process image file.'));
      }
    },
    [handleError]
  );

  const handleExampleClick = useCallback(
    async (example: Example, index: number) => {
      if (status !== 'idle' && status !== 'error') return;

      const requestId = ++exampleLoadIdRef.current;
      setSelectedTile(index);
      setShowGenerator(false);
      setErrorMsg('');
      setThinkingText(null);
      setIsViewerVisible(true);

      const cached = exampleCacheRef.current.get(index);
      if (cached) {
        setImageData(cached.img);
        setVoxelCode(cached.html);
        setViewMode('voxel');
        setStatus('idle');
        return;
      }

      try {
        const htmlResponse = await fetch(example.html);
        if (!htmlResponse.ok) {
          throw new Error(`Could not load example scene (${htmlResponse.status}).`);
        }
        const rawText = await htmlResponse.text();
        const processedHtml = inject3DExporter(
          zoomCamera(hideBodyText(extractHtmlFromText(rawText)))
        );

        // Ignore stale resolution if the user clicked a different tile in the meantime
        if (requestId !== exampleLoadIdRef.current) return;

        exampleCacheRef.current.set(index, { img: example.img, html: processedHtml });
        setImageData(example.img);
        setVoxelCode(processedHtml);
        setViewMode('voxel');
        setStatus('idle');
      } catch (err) {
        if (requestId !== exampleLoadIdRef.current) return;
        handleError(err);
      }
    },
    [handleError, status]
  );

  const handleUserTileClick = useCallback(() => {
    if (status !== 'idle' && status !== 'error') return;

    if (selectedTile === 'user') {
      const willShow = !showGenerator;
      setShowGenerator(willShow);

      if (willShow) {
        setIsViewerVisible(false);
      } else {
        setIsViewerVisible(true);
        if (!userContent) {
          setSelectedTile(null);
        }
      }
    } else {
      setSelectedTile('user');
      setShowGenerator(true);
      setIsViewerVisible(false);

      if (userContent) {
        setImageData(userContent.image);
        setVoxelCode(userContent.voxel);
        setPrompt(userContent.prompt);
        setViewMode(userContent.voxel ? 'voxel' : 'image');
      } else {
        setImageData(null);
        setVoxelCode(null);
        setViewMode('image');
      }
    }
  }, [selectedTile, showGenerator, status, userContent]);

  const handleVoxelize = useCallback(async () => {
    if (!imageData) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('generating_voxels');
    setErrorMsg('');
    setThinkingText(null);
    setIsViewerVisible(true);

    let thoughtBuffer = '';

    try {
      const dataUrl = await ensureImageDataUrl(imageData);
      const codeRaw = await generateVoxelScene(
        dataUrl,
        (thoughtFragment) => {
          thoughtBuffer += thoughtFragment;
          const matches = thoughtBuffer.match(/\*\*([^*]+)\*\*/g);
          if (matches && matches.length > 0) {
            const header = matches[matches.length - 1].replace(/\*\*/g, '').trim();
            setThinkingText(header);
          }
        },
        controller.signal,
        (charCount) => {
          const kb = (charCount / 1024).toFixed(1);
          setThinkingText(`Building Three.js voxel scene (${kb} KB)`);
        }
      );

      const code = inject3DExporter(zoomCamera(hideBodyText(codeRaw)));
      setVoxelCode(code);

      if (selectedTile === 'user') {
        setUserContent((prev) => (prev ? { ...prev, voxel: code } : null));
      }

      setViewMode('voxel');
      setStatus('idle');
      setThinkingText(null);
    } catch (err) {
      handleError(err);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [handleError, imageData, selectedTile]);

  const handleDownload = useCallback(async () => {
    try {
      if (viewMode === 'image' && imageData) {
        const response = await fetch(imageData);
        if (!response.ok) throw new Error('Unable to fetch image for download.');
        const blob = await response.blob();
        const contentType = response.headers.get('content-type') || '';
        const ext =
          imageData.includes('image/jpeg') || contentType.includes('jpeg') ? 'jpg' : 'png';
        triggerFileDownload(blob, `voxelize-image-${Date.now()}.${ext}`);
      } else if (viewMode === 'voxel' && voxelCode) {
        const blob = new Blob([voxelCode], { type: 'text/html;charset=utf-8' });
        triggerFileDownload(blob, `voxel-scene-${Date.now()}.html`);
      }
    } catch (err) {
      console.error('Download failed:', err);
      setErrorMsg('Download failed. Please try again.');
    }
  }, [imageData, viewMode, voxelCode]);

  const handle3DExport = useCallback(
    (format: string) => {
      if (!iframeRef.current?.contentWindow) {
        setErrorMsg('Voxel scene viewer is not ready.');
        return;
      }
      clearExportTimeout();
      setIsExporting3D(true);
      setExportingFormat(format);
      setErrorMsg('');

      exportTimeoutRef.current = setTimeout(() => {
        setIsExporting3D(false);
        setExportingFormat(null);
        setErrorMsg(
          'Export timed out. Please wait for the 3D scene to finish rendering and try again.'
        );
      }, EXPORT_TIMEOUT_MS);

      if (format === 'png') {
        iframeRef.current.contentWindow.postMessage(
          { type: 'CAPTURE_SCREENSHOT_REQUEST' },
          '*'
        );
      } else {
        iframeRef.current.contentWindow.postMessage(
          { type: 'EXPORT_3D_REQUEST', format },
          '*'
        );
      }
    },
    [clearExportTimeout]
  );

  const isLoading = status !== 'idle' && status !== 'error';

  const displayPrompt =
    status === 'generating_image'
      ? useOptimization
        ? `${IMAGE_SYSTEM_PROMPT}\n\nSubject: ${prompt}`
        : prompt
      : status === 'generating_voxels'
        ? VOXEL_PROMPT
        : '';

  return (
    <div className="min-h-screen flex flex-col items-center py-12 px-4 sm:px-6 lg:px-8 font-sans bg-white">
      <div className="w-full max-w-2xl space-y-8">
        {/* Header */}
        <div className="text-center border-b-2 border-black pb-6">
          <h1 className="text-4xl sm:text-5xl font-black leading-[0.9] tracking-tight">
            IMAGE TO VOXEL ART
          </h1>
          <p className="mt-2 text-lg text-gray-600 font-semibold">
            Create voxel art scenes inspired by any image.
          </p>
        </div>

        {/* Example Tiles & User Tile */}
        <TileSelector
          selectedTile={selectedTile}
          userContent={userContent}
          showGenerator={showGenerator}
          isLoading={isLoading}
          onExampleClick={handleExampleClick}
          onUserTileClick={handleUserTileClick}
        />

        {/* Generator Input Section */}
        {showGenerator && (
          <GeneratorPanel
            prompt={prompt}
            aspectRatio={aspectRatio}
            useOptimization={useOptimization}
            isLoading={isLoading}
            isGeneratingImage={status === 'generating_image'}
            onPromptChange={setPrompt}
            onAspectRatioChange={setAspectRatio}
            onOptimizationChange={setUseOptimization}
            onFileSelected={processFile}
            onGenerate={handleImageGenerate}
          />
        )}

        {/* Error Message */}
        {errorMsg && (
          <div
            className="p-4 border-2 border-red-500 bg-red-50 text-red-700 text-sm font-bold animate-in fade-in flex items-center justify-between gap-3"
            role="alert"
          >
            <span>ERROR: {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="px-2 py-0.5 border border-red-500 text-xs uppercase hover:bg-red-100 flex-shrink-0"
              aria-label="Dismiss error"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Viewer & Controls */}
        {isViewerVisible && (
          <SceneViewer
            iframeRef={iframeRef}
            status={status}
            isLoading={isLoading}
            displayPrompt={displayPrompt}
            thinkingText={thinkingText}
            imageData={imageData}
            voxelCode={voxelCode}
            viewMode={viewMode}
            voxelCount={voxelCount}
            onToggleViewMode={() => setViewMode(viewMode === 'image' ? 'voxel' : 'image')}
            onOpenExportModal={() => setShowExportModal(true)}
            onDownload={handleDownload}
            onVoxelize={handleVoxelize}
            onCancelGeneration={handleCancelGeneration}
          />
        )}

        {/* 3D Model Export Format Modal */}
        {showExportModal && (
          <ExportModal
            exportedFile={exportedFile}
            isExporting3D={isExporting3D}
            exportingFormat={exportingFormat}
            isUploadingToDrive={isUploadingToDrive}
            driveUploadStatus={driveUploadStatus}
            onExportFormat={handle3DExport}
            onSaveWithFolderPicker={saveWithFolderPicker}
            onSaveToDrive={handleSaveToDrive}
            onExportAnother={resetExportedFile}
            onClose={closeExportModal}
          />
        )}
      </div>
    </div>
  );
};

export default App;
