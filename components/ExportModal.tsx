/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { EXPORT_FORMATS, type DriveUploadStatus, type ExportedFile } from '../types';

interface ExportModalProps {
  exportedFile: ExportedFile | null;
  isExporting3D: boolean;
  exportingFormat: string | null;
  isUploadingToDrive: boolean;
  driveUploadStatus: DriveUploadStatus;
  onExportFormat: (format: string) => void;
  onSaveWithFolderPicker: (file: ExportedFile) => void;
  onSaveToDrive: () => void;
  onExportAnother: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  exportedFile,
  isExporting3D,
  exportingFormat,
  isUploadingToDrive,
  driveUploadStatus,
  onExportFormat,
  onSaveWithFolderPicker,
  onSaveToDrive,
  onExportAnother,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black bg-opacity-60 flex items-center justify-center p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-white border-4 border-black p-6 sm:p-8 max-w-lg w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] space-y-6 relative">
        {/* Modal Header */}
        <div className="flex justify-between items-start border-b-2 border-black pb-4">
          <div>
            <h2 id="export-modal-title" className="text-2xl font-black uppercase tracking-tight">
              {exportedFile ? '3D Model Ready' : 'Export 3D Model'}
            </h2>
            <p className="text-xs font-bold text-gray-500 uppercase mt-1">
              {exportedFile
                ? `Your .${exportedFile.format.toUpperCase()} file is prepared`
                : 'Choose a standard 3D file format or screenshot to download'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 border-2 border-black hover:bg-gray-100 font-black text-lg leading-none"
            aria-label="Close export modal"
          >
            ✕
          </button>
        </div>

        {exportedFile ? (
          <div className="space-y-5">
            <div className="bg-emerald-50 border-2 border-black p-4 text-center space-y-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
              <div className="text-xl font-black text-emerald-800 uppercase flex items-center justify-center gap-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={3}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                {exportedFile.format === 'png' ? 'Screenshot Ready!' : '3D Model Ready!'}
              </div>
              <p className="text-xs font-bold text-gray-700">
                File:{' '}
                <span className="font-mono bg-white px-2 py-0.5 border border-black font-extrabold text-black">
                  {exportedFile.filename}
                </span>
              </p>
            </div>

            <div className="space-y-3">
              {/* Primary Folder Picker / Save Button */}
              <button
                type="button"
                onClick={() => onSaveWithFolderPicker(exportedFile)}
                className="w-full py-4 bg-black text-white border-2 border-black font-black uppercase text-xs sm:text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-gray-800 active:translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                <svg
                  className="w-5 h-5 text-yellow-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                  />
                </svg>
                Select Folder &amp; Save to Computer
              </button>

              {/* Direct Download Link */}
              <a
                href={exportedFile.blobUrl}
                download={exportedFile.filename}
                rel="noopener noreferrer"
                className="block w-full py-3.5 bg-yellow-300 text-black border-2 border-black font-black uppercase text-xs sm:text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-yellow-400 active:translate-y-0.5 transition-all text-center"
              >
                Download {exportedFile.filename}
              </a>

              {/* Save to Google Drive Button */}
              <button
                type="button"
                onClick={onSaveToDrive}
                disabled={isUploadingToDrive}
                className="w-full py-3.5 bg-blue-100 text-blue-900 border-2 border-black font-black uppercase text-xs sm:text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-blue-200 active:translate-y-0.5 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isUploadingToDrive ? (
                  'Uploading...'
                ) : (
                  <>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M7.71 3.5L1.15 15l3.43 6l6.55-11.5M9.73 15L16.3 3.5H23l-6.57 11.5M21.1 21H7.98l-3.43-6h13.11" />
                    </svg>
                    Save to Google Drive
                  </>
                )}
              </button>
              {driveUploadStatus === 'success' && (
                <p className="text-emerald-700 text-xs font-bold text-center uppercase">
                  Saved to Google Drive!
                </p>
              )}
              {driveUploadStatus === 'error' && (
                <p className="text-red-600 text-xs font-bold text-center uppercase">
                  Failed to upload to Google Drive. Try again.
                </p>
              )}
            </div>

            {/* Clarification Box */}
            <div className="bg-amber-50 border-2 border-black p-3 text-xs space-y-1 text-amber-950 font-medium">
              <p className="font-extrabold uppercase text-[11px] tracking-tight text-amber-900">
                Browser Tip:
              </p>
              <p className="leading-snug">
                If the custom folder dialog does not appear in embedded previews, click{' '}
                <strong>&quot;Download&quot;</strong> to save directly to your Downloads folder.
              </p>
            </div>

            <div className="border-t-2 border-black pt-4 flex justify-between gap-2">
              <button
                type="button"
                onClick={onExportAnother}
                className="px-4 py-2 border-2 border-black font-bold uppercase text-xs hover:bg-gray-100 transition-colors"
              >
                &larr; Export Another Format
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 border-2 border-black bg-black text-white font-bold uppercase text-xs hover:bg-gray-800 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Format Selection List */}
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {EXPORT_FORMATS.map((item) => (
                <div
                  key={item.ext}
                  className="border-2 border-black p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gray-50 hover:bg-white transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-base uppercase">{item.name}</span>
                      <span className="text-[10px] font-extrabold uppercase bg-black text-white px-2 py-0.5">
                        {item.tag}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-gray-600 leading-snug">{item.desc}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onExportFormat(item.ext)}
                    disabled={isExporting3D}
                    className="px-4 py-2 bg-black text-white border-2 border-black font-bold uppercase text-xs hover:bg-gray-800 disabled:opacity-50 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 whitespace-nowrap flex-shrink-0 self-start sm:self-center"
                  >
                    {isExporting3D && exportingFormat === item.ext
                      ? 'Exporting...'
                      : item.ext === 'png'
                        ? 'Capture Image'
                        : `Export .${item.ext}`}
                  </button>
                </div>
              ))}
            </div>

            {/* Modal Footer */}
            <div className="border-t-2 border-black pt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 border-2 border-black font-bold uppercase text-xs hover:bg-gray-100 transition-colors"
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
