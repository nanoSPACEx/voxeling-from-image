/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { IMAGE_SYSTEM_PROMPT } from '../services/gemini';
import { ALLOWED_MIME_TYPES, ASPECT_RATIOS, SAMPLE_PROMPTS } from '../types';

interface GeneratorPanelProps {
  prompt: string;
  aspectRatio: string;
  useOptimization: boolean;
  isLoading: boolean;
  isGeneratingImage: boolean;
  onPromptChange: (value: string) => void;
  onAspectRatioChange: (value: string) => void;
  onOptimizationChange: (value: boolean) => void;
  onFileSelected: (file: File) => void;
  onGenerate: () => void;
}

export const GeneratorPanel: React.FC<GeneratorPanelProps> = ({
  prompt,
  aspectRatio,
  useOptimization,
  isLoading,
  isGeneratingImage,
  onPromptChange,
  onAspectRatioChange,
  onOptimizationChange,
  onFileSelected,
  onGenerate,
}) => {
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Scoped to GeneratorPanel so placeholder rotation never re-renders the main viewer/iframe
  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % SAMPLE_PROMPTS.length);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    // Reset input so re-selecting the same file still fires onChange
    event.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoading && prompt.trim()) {
      onGenerate();
    }
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-top-4 fade-in duration-300 border-2 border-black p-6 bg-gray-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] relative z-10">
      {/* Upload Section */}
      <div className="w-full">
        <label className="block text-sm font-bold mb-2 uppercase">Upload Image</label>
        <div
          role="button"
          tabIndex={0}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`
            w-full h-64 border-2 border-dashed border-black flex flex-col items-center justify-center cursor-pointer transition-colors
            ${isDragging ? 'bg-gray-200' : 'bg-white hover:bg-gray-50'}
          `}
        >
          <input
            type="file"
            accept={ALLOWED_MIME_TYPES.join(',')}
            ref={fileInputRef}
            onChange={handleFileUpload}
            className="hidden"
          />
          <p className="font-bold uppercase text-sm text-gray-600">
            Drag and drop or click to upload image
          </p>
          <p className="text-xs font-semibold text-gray-400 uppercase mt-1">
            PNG, JPEG, WEBP, HEIC
          </p>
        </div>
      </div>

      <div className="relative flex items-center justify-center w-full">
        <div className="border-t-2 border-gray-200 w-full absolute" />
        <span className="bg-gray-50 px-3 text-xs font-bold text-gray-400 uppercase relative z-10">
          OR
        </span>
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-4">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-grow w-full">
            <label htmlFor="prompt" className="block text-sm font-bold mb-2 uppercase">
              Generate with Gemini Flash Image
            </label>
            <input
              id="prompt"
              type="text"
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder={SAMPLE_PROMPTS[placeholderIndex]}
              aria-label="Image prompt description"
              className="w-full px-3 border-2 border-black focus:outline-none focus:ring-0 rounded-none text-lg placeholder-gray-400 bg-white h-12"
              disabled={isLoading}
            />
          </div>
          <div className="w-full sm:w-40 flex-shrink-0">
            <label htmlFor="aspect" className="block text-sm font-bold mb-2 uppercase">
              Aspect ratio
            </label>
            <select
              id="aspect"
              value={aspectRatio}
              onChange={(e) => onAspectRatioChange(e.target.value)}
              disabled={isLoading}
              aria-label="Select aspect ratio"
              className="w-full px-3 border-2 border-black focus:outline-none rounded-none bg-white h-12"
            >
              {ASPECT_RATIOS.map((ratio) => (
                <option key={ratio} value={ratio}>
                  {ratio}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-end items-center gap-6 mt-2">
          <label
            className="flex items-center cursor-pointer select-none"
            title={`Add instruction: ${IMAGE_SYSTEM_PROMPT}`}
          >
            <div className="relative">
              <input
                type="checkbox"
                className="sr-only"
                checked={useOptimization}
                onChange={(e) => onOptimizationChange(e.target.checked)}
                disabled={isLoading}
                aria-label="Toggle scene prompt optimization"
              />
              <div
                className={`block w-10 h-6 border-2 border-black ${
                  useOptimization ? 'bg-black' : 'bg-gray-500'
                }`}
              />
              <div
                className={`dot absolute left-1 top-1 bg-white w-4 h-4 transition-transform ${
                  useOptimization ? 'translate-x-4' : ''
                }`}
              />
            </div>
            <div className="ml-3 text-sm font-bold uppercase">Optimise Scene</div>
          </label>

          <button
            type="submit"
            disabled={isLoading || !prompt.trim()}
            title="Generate a new image based on your prompt"
            aria-label="Generate image"
            className="w-full sm:w-40 h-12 bg-black text-white border-2 border-black font-bold uppercase hover:bg-gray-900 disabled:opacity-50 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,0.5)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] text-sm whitespace-nowrap"
          >
            {isGeneratingImage ? 'Generating...' : 'Generate'}
          </button>
        </div>
      </form>
    </div>
  );
};
