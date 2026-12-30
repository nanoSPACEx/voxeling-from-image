/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { AppStatus } from '../types';

interface SceneViewerProps {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  status: AppStatus;
  isLoading: boolean;
  displayPrompt: string;
  thinkingText: string | null;
  imageData: string | null;
  voxelCode: string | null;
  viewMode: 'image' | 'voxel';
  voxelCount: number | null;
  onToggleViewMode: () => void;
  onOpenExportModal: () => void;
  onDownload: () => void;
  onVoxelize: () => void;
  onCancelGeneration: () => void;
}

export const SceneViewer: React.FC<SceneViewerProps> = ({
  iframeRef,
  status,
  isLoading,
  displayPrompt,
  thinkingText,
  imageData,
  voxelCode,
  viewMode,
  voxelCount,
  onToggleViewMode,
  onOpenExportModal,
  onDownload,
  onVoxelize,
  onCancelGeneration,
}) => {
  return (
    <div className="space-y-2">
      {/* Viewer Section */}
      <div
        className="w-full aspect-square border-2 border-black relative bg-gray-50 flex items-center justify-center overflow-hidden shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
        role="region"
        aria-label="Content Viewer"
      >
        {/* Loading Overlay */}
        {isLoading && (
          <div
            className="absolute inset-0 bg-white z-20 flex flex-col items-start justify-center p-8 sm:p-12 overflow-hidden"
            aria-live="polite"
          >
            <div className="w-full max-w-3xl mb-10 text-xl font-bold tracking-tight">
              {status === 'generating_image'
                ? 'Generating image with Gemini...'
                : 'Generating Three.js voxel art with Gemini...'}
            </div>

            {/* Prompt Display */}
            <div className="w-full max-w-3xl mb-8 opacity-70 font-mono text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed border-l-2 border-gray-300 pl-4 max-h-[40%] overflow-y-auto">
              {status === 'generating_voxels' && imageData && (
                <img
                  src={imageData}
                  alt="Source"
                  className="inline-block h-[1.5em] w-auto mr-2 align-middle border border-gray-300"
                />
              )}
              <span className="align-middle">{displayPrompt}</span>
            </div>

            {/* Thinking Text */}
            <div className="w-full max-w-3xl opacity-70 font-mono text-xs sm:text-sm whitespace-pre-wrap break-words max-h-[30%] overflow-y-auto mb-6">
              {thinkingText ? (
                <span>
                  {thinkingText}
                  <span className="loading-dots" />
                </span>
              ) : (
                <span className="loading-dots">Thinking</span>
              )}
            </div>

            <button
              type="button"
              onClick={onCancelGeneration}
              className="px-4 py-2 border-2 border-black bg-white text-black font-bold uppercase text-xs hover:bg-gray-100 transition-colors shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
            >
              Cancel
            </button>
          </div>
        )}

        {!imageData && !isLoading && status !== 'error' && (
          <div className="text-gray-400 text-center px-6 pointer-events-none">
            <p className="text-lg">Select an example, or generate your own!</p>
          </div>
        )}

        {imageData && viewMode === 'image' && (
          <img
            src={imageData}
            alt="Generated or Uploaded"
            className="w-full h-full object-contain"
          />
        )}

        {voxelCode && viewMode === 'voxel' && (
          <>
            <iframe
              ref={iframeRef}
              title="Voxel Scene"
              srcDoc={voxelCode}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-same-origin allow-popups allow-downloads"
            />
            <div className="absolute top-3 right-3 bg-black text-white text-xs font-black px-3 py-1.5 border-2 border-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] flex items-center gap-2 z-10 pointer-events-none select-none">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>
                {voxelCount !== null
                  ? `${voxelCount.toLocaleString()} Voxels`
                  : 'Calculating Voxels...'}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-4 pt-4">
        {imageData && voxelCode && (
          <button
            type="button"
            onClick={onToggleViewMode}
            disabled={isLoading}
            title={viewMode === 'image' ? 'Switch to voxel scene view' : 'Switch to source image view'}
            aria-label={viewMode === 'image' ? 'Switch to voxel view' : 'Switch to image view'}
            className="flex-1 min-w-[140px] py-4 border-2 border-black bg-white font-bold uppercase transition-all duration-200 disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-gray-50 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
          >
            {viewMode === 'image' ? 'View Scene' : 'View Image'}
          </button>
        )}

        {viewMode === 'voxel' && voxelCode && (
          <button
            type="button"
            onClick={onOpenExportModal}
            disabled={isLoading}
            title="Download 3D model format (GLB, JSON, GLTF, OBJ, PLY, STL, Screenshot)"
            aria-label="Download 3D Model"
            className="flex-1 min-w-[160px] py-4 bg-black text-white border-2 border-black font-bold uppercase transition-all duration-200 disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,0.5)] hover:bg-gray-900 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] flex items-center justify-center gap-2"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2.5}
              stroke="currentColor"
              className="w-5 h-5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"
              />
            </svg>
            Download 3D Model
          </button>
        )}

        {((viewMode === 'image' && imageData) || (viewMode === 'voxel' && voxelCode)) && (
          <button
            type="button"
            onClick={onDownload}
            disabled={isLoading}
            title={
              viewMode === 'image'
                ? 'Download the generated image'
                : 'Download the voxel HTML viewer file'
            }
            aria-label={viewMode === 'image' ? 'Download image' : 'Download HTML'}
            className="flex-1 min-w-[140px] py-4 border-2 border-black bg-white font-bold uppercase transition-all duration-200 disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-gray-50 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
          >
            {viewMode === 'image' ? 'Download Image' : 'Download HTML'}
          </button>
        )}

        {imageData && (
          <button
            type="button"
            onClick={onVoxelize}
            disabled={isLoading}
            title="Generate 3D voxel art from this image"
            aria-label="Generate voxel art"
            className={`flex-1 min-w-[160px] py-4 border-2 border-black font-bold uppercase disabled:opacity-50 transition-all duration-200 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ${
              viewMode === 'image'
                ? 'bg-black text-white'
                : 'bg-white text-black hover:bg-gray-50'
            }`}
          >
            {voxelCode ? 'Regenerate voxels' : 'Generate voxels'}
          </button>
        )}
      </div>
    </div>
  );
};
