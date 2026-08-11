/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useRef, useEffect } from 'react';
import { generateImage, generateVoxelScene, IMAGE_SYSTEM_PROMPT, VOXEL_PROMPT } from './services/gemini';
import { extractHtmlFromText, hideBodyText, zoomCamera, inject3DExporter } from './utils/html';
import { googleSignIn, initAuth } from './auth';

import example1Raw from './public/examples/example1.html?raw';
import example2Raw from './public/examples/example2.html?raw';
import example3Raw from './public/examples/example3.html?raw';

const RAW_EXAMPLES = [example1Raw, example2Raw, example3Raw];

type AppStatus = 'idle' | 'generating_image' | 'generating_voxels' | 'error';

// Available aspect ratios
const ASPECT_RATIOS = ["1:1", "3:4", "4:3", "16:9", "9:16"];

// Allowed file types
const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif'
];

const SAMPLE_PROMPTS = [
    "A tree house under the sea",
    "A cyberpunk street food stall", 
    "An ancient temple floating in the sky",
    "A cozy winter cabin with smoke",
    "A futuristic mars rover",
    "A dragon guarding gold"
];

interface Example {
  img: string;
  html: string;
}

const EXAMPLES: Example[] = [
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example1.png', html: '/examples/example1.html' },
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example2.png', html: '/examples/example2.html' },
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example3.png', html: '/examples/example3.html' },
];

const App: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  
  // Main View State
  const [imageData, setImageData] = useState<string | null>(null);
  const [voxelCode, setVoxelCode] = useState<string | null>(null);
  
  // User Content Persistence (Stores the user's work separately from examples)
  const [userContent, setUserContent] = useState<{
      image: string;
      voxel: string | null;
      prompt: string;
  } | null>(null);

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
  
  const [loadedThumbnails, setLoadedThumbnails] = useState<Record<string, string>>({});

  // New UI States
  const [isDragging, setIsDragging] = useState(false);
  const [isViewerVisible, setIsViewerVisible] = useState(true);

  // 3D Export States
  const [isExporting3D, setIsExporting3D] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [voxelCount, setVoxelCount] = useState<number | null>(null);
  const [exportedFile, setExportedFile] = useState<{
    filename: string;
    mimeType: string;
    format: string;
    blob: Blob;
    blobUrl: string;
  } | null>(null);
  const [isUploadingToDrive, setIsUploadingToDrive] = useState(false);
  const [driveUploadStatus, setDriveUploadStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const handleDriveLogin = async () => {
    if (!exportedFile) return;
    setIsUploadingToDrive(true);
    setDriveUploadStatus('idle');
    try {
      const result = await googleSignIn();
      if (!result) throw new Error('Failed to sign in');

      const metadata = {
        name: exportedFile.filename,
        mimeType: exportedFile.mimeType,
      };
      
      // 1. Create file metadata
      const metadataRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${result.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(metadata),
      });

      if (!metadataRes.ok) throw new Error('Failed to create file metadata');
      const fileMeta = await metadataRes.json();

      // 2. Upload file content
      const uploadRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileMeta.id}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${result.accessToken}`,
          'Content-Type': exportedFile.mimeType,
        },
        body: exportedFile.blob,
      });

      if (uploadRes.ok) {
        setDriveUploadStatus('success');
      } else {
        setDriveUploadStatus('error');
      }
    } catch (err) {
      console.error('Error uploading to drive:', err);
      setDriveUploadStatus('error');
    } finally {
      setIsUploadingToDrive(false);
    }
  };

  // Helper to trigger clean client-side file downloads
  const triggerFileDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
      URL.revokeObjectURL(url);
    }, 3000);
  };

  // Helper to prompt user for native OS folder picker save dialog
  const saveWithFolderPicker = async (file: {
    filename: string;
    mimeType: string;
    format: string;
    blob: Blob;
    blobUrl: string;
  }) => {
    if (!file) return false;

    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: file.filename,
          types: [{
            description: `${file.format.toUpperCase()} 3D Model File`,
            accept: {
              [file.mimeType]: ['.' + file.format]
            }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(file.blob);
        await writable.close();
        return true;
      } catch (err: any) {
        if (err.name === 'AbortError') {
          return false;
        }
        console.warn("Folder picker error or restricted in iframe context, executing direct download fallback", err);
      }
    }

    triggerFileDownload(file.blob, file.filename);
    return false;
  };

  // Handle 3D Export Response & Voxel Count Messages from iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data) return;

      if (event.data.type === 'VOXEL_COUNT_UPDATE') {
        if (typeof event.data.voxelCount === 'number') {
          setVoxelCount(event.data.voxelCount);
        }
      }

      if (event.data.type === 'EXPORT_3D_RESPONSE') {
        setIsExporting3D(false);
        setExportingFormat(null);

        if (event.data.success) {
          const { arrayBuffer, dataText, mimeType, filename, format } = event.data;
          let blob: Blob;

          if (arrayBuffer && (arrayBuffer instanceof ArrayBuffer || arrayBuffer.byteLength !== undefined)) {
            blob = new Blob([arrayBuffer], { type: mimeType || 'application/octet-stream' });
          } else if (dataText) {
            blob = new Blob([dataText], { type: mimeType || 'text/plain' });
          } else {
            blob = new Blob([''], { type: mimeType || 'application/octet-stream' });
          }

          const fileFormat = format || event.data.format || 'glb';
          const finalFilename = filename || `voxel-model-${Date.now()}.${fileFormat}`;
          const fileObj = {
            filename: finalFilename,
            mimeType: mimeType || 'application/octet-stream',
            format: fileFormat,
            blob,
            blobUrl: URL.createObjectURL(blob)
          };

          setExportedFile(fileObj);
          triggerFileDownload(blob, finalFilename);
        } else {
          setErrorMsg(event.data.error || 'Failed to export 3D model format.');
        }
      } else if (event.data.type === 'CAPTURE_SCREENSHOT_RESPONSE') {
        setIsExporting3D(false);
        setExportingFormat(null);
        if (event.data.success) {
          const dataUrl = event.data.dataUrl;
          // Convert dataURL to Blob
          const arr = dataUrl.split(',');
          const mime = arr[0].match(/:(.*?);/)[1];
          const bstr = atob(arr[1]);
          let n = bstr.length;
          const u8arr = new Uint8Array(n);
          while (n--) {
            u8arr[n] = bstr.charCodeAt(n);
          }
          const blob = new Blob([u8arr], { type: mime });
          
          const filename = `voxel-screenshot-${Date.now()}.png`;
          
          const fileObj = {
            filename,
            mimeType: mime,
            format: 'png',
            blob,
            blobUrl: URL.createObjectURL(blob)
          };

          setExportedFile(fileObj);
          triggerFileDownload(blob, filename);
        } else {
          setErrorMsg(event.data.error || 'Failed to capture screenshot.');
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Rotate placeholders
  useEffect(() => {
    const interval = setInterval(() => {
        setPlaceholderIndex((prev) => (prev + 1) % SAMPLE_PROMPTS.length);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Load thumbnails via fetch to bypass potential img tag static serving issues
  useEffect(() => {
    const createdUrls: string[] = [];
    const loadThumbnails = async () => {
      const loaded: Record<string, string> = {};
      await Promise.all(EXAMPLES.map(async (ex) => {
        try {
          const response = await fetch(ex.img);
          if (response.ok) {
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            loaded[ex.img] = url;
          }
        } catch (e) {
          console.error("Failed to load thumbnail:", ex.img, e);
        }
      }));
      setLoadedThumbnails(loaded);
    };
    loadThumbnails();

    return () => {
        // Cleanup object URLs to avoid memory leaks
        createdUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  const handleError = (err: any) => {
    setStatus('error');
    setErrorMsg(err.message || 'An unexpected error occurred.');
    console.error(err);
  };

  const handleImageGenerate = async () => {
    if (!prompt.trim()) return;
    
    // Ensure we are effectively on the user tile logic
    setStatus('generating_image');
    setErrorMsg('');
    setImageData(null);
    setVoxelCode(null);
    setThinkingText(null);
    setViewMode('image');
    
    // Reveal viewer when generation starts
    setIsViewerVisible(true);

    try {
      // Pass the optimization flag directly to the generation service
      const imageUrl = await generateImage(prompt, aspectRatio, useOptimization);
      
      // Update User Content
      const newUserContent = {
          image: imageUrl,
          voxel: null,
          prompt: prompt
      };
      setUserContent(newUserContent);
      
      // Update View
      setImageData(imageUrl);
      setVoxelCode(null);
      setSelectedTile('user');
      
      setStatus('idle');
      setShowGenerator(false); // Close generator on success
    } catch (err) {
      handleError(err);
    }
  };

  const processFile = (file: File) => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      handleError(new Error("Invalid file type. Please upload PNG, JPEG, WEBP, HEIC, or HEIF."));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      
      // Update User Content
      const newUserContent = {
          image: result,
          voxel: null,
          prompt: ''
      };
      setUserContent(newUserContent);

      // Update View
      setImageData(result);
      setVoxelCode(null);
      setViewMode('image');
      setStatus('idle');
      setErrorMsg('');
      setSelectedTile('user');
      setShowGenerator(false);
      
      // Reveal viewer on upload
      setIsViewerVisible(true);
    };
    reader.onerror = () => handleError(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) processFile(file);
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
        processFile(file);
    }
  };

  const handleExampleClick = async (example: Example, index: number) => {
    if (status !== 'idle' && status !== 'error') return;
    
    setSelectedTile(index);
    setShowGenerator(false);
    setErrorMsg('');
    setThinkingText(null);
    setIsViewerVisible(true);
    
    try {
      // 1. Fetch Image
      const imgResponse = await fetch(example.img);
      if (!imgResponse.ok) throw new Error(`Failed to load example image: ${imgResponse.statusText}`);
      const imgBlob = await imgResponse.blob();
      
      const base64Img = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(imgBlob);
      });

      // 2. Fetch HTML
      let htmlText = '';
      try {
        const htmlResponse = await fetch(example.html);
        if (htmlResponse.ok) {
            const rawText = await htmlResponse.text();
            // Extract, clean, zoom, and inject 3D Exporter
            htmlText = inject3DExporter(zoomCamera(hideBodyText(extractHtmlFromText(rawText))));
        } else if (RAW_EXAMPLES[index]) {
            htmlText = inject3DExporter(zoomCamera(hideBodyText(extractHtmlFromText(RAW_EXAMPLES[index]))));
        } else {
            console.warn("HTML file not found, using placeholder");
            htmlText = `<html><body><p>${example.html} not found.</p></body></html>`;
        }
      } catch (e) {
          if (RAW_EXAMPLES[index]) {
              htmlText = inject3DExporter(zoomCamera(hideBodyText(extractHtmlFromText(RAW_EXAMPLES[index]))));
          } else {
              console.warn("Failed to fetch HTML", e);
              htmlText = "<html><body>Error loading example scene.</body></html>";
          }
      }

      setImageData(base64Img);
      setVoxelCode(htmlText);
      setViewMode('voxel'); // Switch directly to voxel view for examples
      setStatus('idle');

    } catch (err) {
      handleError(err);
    }
  };

  const handleUserTileClick = () => {
      if (status !== 'idle' && status !== 'error') return;

      if (selectedTile === 'user') {
          // Already selected? Toggle generator to allow editing/regenerating
          const willShow = !showGenerator;
          setShowGenerator(willShow);
          
          if (willShow) {
            // If opening generator, hide viewer until action taken
            setIsViewerVisible(false);
          } else {
            // If closing generator, if we have content, show it. 
            // If no content, show placeholder (and deselect tile to reset state).
            setIsViewerVisible(true);
            
            if (!userContent) {
              setSelectedTile(null);
            }
          }
      } else {
          // Switch to user content or initialize it
          setSelectedTile('user');
          setShowGenerator(true); 
          
          // Hide viewer when initializing create mode
          setIsViewerVisible(false);

          if (userContent) {
              setImageData(userContent.image);
              setVoxelCode(userContent.voxel);
              setPrompt(userContent.prompt); // Restore prompt
              setViewMode(userContent.voxel ? 'voxel' : 'image');
          } else {
              // If no content yet, clear the view to show default placeholder
              setImageData(null);
              setVoxelCode(null);
              setViewMode('image');
          }
      }
  };

  const handleVoxelize = async () => {
    if (!imageData) return;
    setStatus('generating_voxels');
    setErrorMsg('');
    setThinkingText(null);
    // Ensure visible during processing
    setIsViewerVisible(true);
    
    let thoughtBuffer = "";

    try {
      const codeRaw = await generateVoxelScene(imageData, (thoughtFragment) => {
          thoughtBuffer += thoughtFragment;
          
          const matches = thoughtBuffer.match(/\*\*([^*]+)\*\*/g);
          
          if (matches && matches.length > 0) {
              const lastMatch = matches[matches.length - 1];
              const header = lastMatch.replace(/\*\*/g, '').trim();
              setThinkingText(prev => prev === header ? prev : header);
          }
      });
      
      // Clean, Zoom, and Inject 3D Exporter
      const code = inject3DExporter(zoomCamera(hideBodyText(codeRaw)));
      setVoxelCode(code);
      
      // Update persisted user content if we are working on the user tile
      if (selectedTile === 'user') {
          setUserContent(prev => prev ? ({...prev, voxel: code}) : null);
      }
      
      setViewMode('voxel');
      setStatus('idle');
      setThinkingText(null);
    } catch (err) {
      handleError(err);
    }
  };

  const handleDownload = async () => {
    try {
      if (viewMode === 'image' && imageData) {
        const response = await fetch(imageData);
        const blob = await response.blob();
        const contentType = response.headers.get('content-type') || '';
        const ext = imageData.includes('image/jpeg') || contentType.includes('jpeg') ? 'jpg' : 'png';
        triggerFileDownload(blob, `voxelize-image-${Date.now()}.${ext}`);
      } else if (viewMode === 'voxel' && voxelCode) {
        const blob = new Blob([voxelCode], { type: 'text/html;charset=utf-8' });
        triggerFileDownload(blob, `voxel-scene-${Date.now()}.html`);
      }
    } catch (err) {
      console.error("Download failed:", err);
      // Fallback
      if (viewMode === 'image' && imageData) {
        window.open(imageData, '_blank');
      }
    }
  };

  const handle3DExport = (format: string) => {
    if (!iframeRef.current || !iframeRef.current.contentWindow) {
      setErrorMsg('Voxel scene viewer is not ready.');
      return;
    }
    setIsExporting3D(true);
    setExportingFormat(format);
    setErrorMsg('');

    if (format === 'png') {
      iframeRef.current.contentWindow.postMessage({
        type: 'CAPTURE_SCREENSHOT_REQUEST'
      }, '*');
    } else {
      iframeRef.current.contentWindow.postMessage({
        type: 'EXPORT_3D_REQUEST',
        format: format
      }, '*');
    }
  };

  const isLoading = status !== 'idle' && status !== 'error';

  // Construct the display prompt for loading screen
  const getDisplayPrompt = () => {
    if (status === 'generating_image') {
      return useOptimization ? `${IMAGE_SYSTEM_PROMPT}\n\nSubject: ${prompt}` : prompt;
    }
    if (status === 'generating_voxels') {
      return VOXEL_PROMPT;
    }
    return '';
  };

  return (
    <div className="min-h-screen flex flex-col items-center py-12 px-4 sm:px-6 lg:px-8 font-sans bg-white">
      <style>
        {`
          .loading-dots::after {
            content: '';
            animation: dots 2s steps(4, end) infinite;
          }
          @keyframes dots {
            0%, 20% { content: ''; }
            40% { content: '.'; }
            60% { content: '..'; }
            80% { content: '...'; }
          }
        `}
      </style>
      <div className="w-full max-w-2xl space-y-8">
        
        {/* Header */}
        <div className="text-center border-b-2 border-black pb-6">
          <h1 className="text-4xl sm:text-5xl font-black leading-[0.9] tracking-tight">IMAGE TO VOXEL ART</h1>
          <p className="mt-2 text-lg text-gray-600 font-semibold">Create voxel art scenes inspired by any image, with Gemini 3.</p>
        </div>

        {/* Example Tiles & User Tile */}
        <div className="grid grid-cols-4 gap-4 w-full">
            {EXAMPLES.map((ex, idx) => (
                <button
                    key={idx}
                    type="button"
                    onClick={() => handleExampleClick(ex, idx)}
                    disabled={isLoading}
                    aria-label={`Load Example ${idx + 1}`}
                    className={`aspect-square relative overflow-hidden group focus:outline-none disabled:opacity-50 cursor-pointer bg-gray-100 transition-all duration-200
                        border-2 border-black
                        active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:scale-100
                        ${selectedTile === idx 
                            ? 'scale-[1.02] shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] -translate-y-1' 
                            : 'hover:border-gray-600 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'}
                    `}
                    title="Click to view example scene"
                >
                     {loadedThumbnails[ex.img] ? (
                        <img 
                            src={loadedThumbnails[ex.img]} 
                            alt={`Example ${idx + 1}`} 
                            className="w-full h-full object-cover"
                        />
                     ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gray-200 text-gray-400 text-xs uppercase font-bold animate-pulse">
                            Loading...
                        </div>
                     )}
                     {selectedTile !== idx && <div className="absolute inset-0 bg-white bg-opacity-40 group-hover:bg-opacity-0 transition-all duration-200"></div>}
                </button>
            ))}
            
             {/* User Generate / Generated Tile */}
             <button
                type="button"
                onClick={handleUserTileClick}
                disabled={isLoading}
                aria-label="Generate new scene"
                className={`aspect-square flex flex-col items-center justify-center transition-all duration-200 focus:outline-none disabled:opacity-50 group overflow-hidden relative border-2 border-black
                    active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:scale-100
                    ${selectedTile === 'user' ? 'scale-[1.02] -translate-y-1' : 'hover:border-gray-600 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'}
                    ${!userContent && !showGenerator ? 'bg-white text-black hover:bg-gray-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]' : 'bg-white'}
                    ${showGenerator && selectedTile === 'user' 
                        ? 'bg-black text-white shadow-[4px_4px_0px_0px_#888]' 
                        : (selectedTile === 'user' ? 'shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]' : 'shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]')}
                `}
                title={userContent ? "View Generated Image" : "Generate New Image"}
             >
                 {userContent ? (
                     <>
                        <img src={userContent.image} alt="My Generation" className="w-full h-full object-cover" />
                        
                        {/* Overlay when deselected */}
                        {selectedTile !== 'user' && (
                             <div className="absolute inset-0 bg-black bg-opacity-30 flex items-center justify-center group-hover:bg-opacity-50 transition-all">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-12 h-12 text-white drop-shadow-md">
                                    <path strokeLinecap="square" strokeLinejoin="miter" d="M12 4.5v15m7.5-7.5h-15" />
                                </svg>
                             </div>
                        )}

                        {/* Overlay when editing */}
                        {selectedTile === 'user' && showGenerator && (
                            <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center">
                                <span className="text-white font-bold uppercase text-sm">Editing</span>
                            </div>
                        )}
                     </>
                 ) : (
                    <>
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={`w-10 h-10 transition-transform duration-300 ${showGenerator ? 'rotate-45' : 'group-hover:scale-110'}`}>
                            <path strokeLinecap="square" strokeLinejoin="miter" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        <span className="text-xs font-bold uppercase mt-2">{showGenerator ? 'Close' : 'Generate'}</span>
                    </>
                 )}
             </button>
        </div>

        {/* Generator Input Section (Collapsible) */}
        {showGenerator && (
            <div className="space-y-6 animate-in slide-in-from-top-4 fade-in duration-300 border-2 border-black p-6 bg-gray-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] relative z-10">
            
            {/* Upload Section */}
            <div className="w-full">
                <label className="block text-sm font-bold mb-2 uppercase">
                    Upload Image
                </label>
                <div 
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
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
                    <p className="font-bold uppercase text-sm text-gray-600">Drag and drop or click to upload image</p>
                </div>
            </div>
            
            <div className="relative flex items-center justify-center w-full">
                 <div className="border-t-2 border-gray-200 w-full absolute"></div>
                 <span className="bg-gray-50 px-3 text-xs font-bold text-gray-400 uppercase relative z-10">OR</span>
            </div>

            <div className="flex flex-col md:flex-row gap-4 items-end">
                <div className="flex-grow w-full">
                <label htmlFor="prompt" className="block text-sm font-bold mb-2 uppercase">
                    Generate with Gemini 2.5 Flash Image
                </label>
                <input
                    id="prompt"
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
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
                        onChange={(e) => setAspectRatio(e.target.value)}
                        disabled={isLoading}
                        aria-label="Select aspect ratio"
                        className="w-full px-3 border-2 border-black focus:outline-none rounded-none bg-white h-12"
                    >
                        {ASPECT_RATIOS.map(ratio => (
                            <option key={ratio} value={ratio}>{ratio}</option>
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
                        onChange={(e) => setUseOptimization(e.target.checked)}
                        disabled={isLoading}
                        aria-label="Toggle scene prompt optimization"
                    />
                    <div className={`block w-10 h-6 border-2 border-black ${useOptimization ? 'bg-black' : 'bg-gray-500'}`}></div>
                    <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 transition-transform ${useOptimization ? 'translate-x-4' : ''}`}></div>
                    </div>
                    <div className="ml-3 text-sm font-bold uppercase">Optimise Scene</div>
                </label>

                <button
                    type="button"
                    onClick={handleImageGenerate}
                    disabled={isLoading || !prompt.trim()}
                    title="Generate a new image based on your prompt"
                    aria-label="Generate image"
                    className="w-full sm:w-40 h-12 bg-black text-white border-2 border-black font-bold uppercase hover:bg-gray-900 disabled:opacity-50 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,0.5)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] text-sm whitespace-nowrap"
                >
                    {status === 'generating_image' ? 'Generating...' : 'Generate'}
                </button>
            </div>
            </div>
        )}

        {/* Error Message */}
        {errorMsg && (
          <div className="p-4 border-2 border-red-500 bg-red-50 text-red-700 text-sm font-bold animate-in fade-in" role="alert">
            ERROR: {errorMsg}
          </div>
        )}

        {/* Viewer & Buttons Wrapper */}
        <div className="space-y-2">
            {/* Viewer Section */}
            {isViewerVisible && (
            <div className="w-full aspect-square border-2 border-black relative bg-gray-50 flex items-center justify-center overflow-hidden shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]" role="region" aria-label="Content Viewer">
            
            {/* Loading Overlay */}
            {isLoading && (
                <div className="absolute inset-0 bg-white z-20 flex flex-col items-start justify-center p-8 sm:p-12 overflow-hidden" aria-live="polite">
                    {/* Model Status */}
                    <div className="w-full max-w-3xl mb-10 text-xl font-bold tracking-tight">
                        {status === 'generating_image' 
                            ? 'Generating three.js scene with Gemini 2.5 Flash Image' 
                            : 'Generating three.js scene with Gemini 3 Pro'}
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
                        <span className="align-middle">{getDisplayPrompt()}</span>
                    </div>

                    {/* Thinking Text */}
                    <div className="w-full max-w-3xl opacity-70 font-mono text-xs sm:text-sm whitespace-pre-wrap break-words max-h-[40%] overflow-y-auto">
                        {thinkingText ? (
                            <span>
                                {thinkingText}
                                <span className="loading-dots"></span>
                            </span>
                        ) : (
                            <span className="loading-dots">Thinking</span>
                        )}
                    </div>
                </div>
            )}

            {!imageData && !isLoading && status !== 'error' && (
                <div className="text-gray-400 text-center px-6 pointer-events-none">
                <p className="text-lg">Select an example, or generate your own!</p>
                </div>
            )}

            {imageData && viewMode === 'image' && (
                <img src={imageData} alt="Generated or Uploaded" className="w-full h-full object-contain" />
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
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>{voxelCount !== null ? `${voxelCount.toLocaleString()} Voxels` : 'Calculating Voxels...'}</span>
                </div>
              </>
            )}
            </div>
            )}

            {/* Action Buttons  */}
            {isViewerVisible && (
            <div className="flex flex-wrap gap-4 pt-4">
            {imageData && voxelCode && (
                <button
                type="button"
                onClick={() => setViewMode(viewMode === 'image' ? 'voxel' : 'image')}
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
                onClick={() => setShowExportModal(true)}
                disabled={isLoading}
                title="Download 3D model format (GLB, OBJ, PLY, STL, GLTF)"
                aria-label="Download 3D Model"
                className="flex-1 min-w-[160px] py-4 bg-black text-white border-2 border-black font-bold uppercase transition-all duration-200 disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,0.5)] hover:bg-gray-900 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,0.5)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,0.5)] flex items-center justify-center gap-2"
                >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                Download 3D Model
                </button>
            )}

            {((viewMode === 'image' && imageData) || (viewMode === 'voxel' && voxelCode)) && (
                <button
                type="button"
                onClick={handleDownload}
                disabled={isLoading}
                title={viewMode === 'image' ? 'Download the generated image' : 'Download the voxel HTML viewer file'}
                aria-label={viewMode === 'image' ? 'Download image' : 'Download HTML'}
                className="flex-1 min-w-[140px] py-4 border-2 border-black bg-white font-bold uppercase transition-all duration-200 disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-gray-50 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
                >
                {viewMode === 'image' ? 'Download Image' : 'Download HTML'}
                </button>
            )}
            
            {imageData && (
                <button
                type="button"
                onClick={handleVoxelize}
                disabled={isLoading}
                title="Generate 3D voxel art from this image using Gemini 3 Pro"
                aria-label="Generate voxel art"
                className={`flex-1 min-w-[160px] py-4 border-2 border-black font-bold uppercase disabled:opacity-50 transition-all duration-200 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ${viewMode === 'image' ? 'bg-black text-white' : 'bg-white text-black hover:bg-gray-50'}`}
                >
                {voxelCode ? 'Regenerate voxels' : 'Generate voxels'}
                </button>
            )}
            </div>
            )}
        </div>

        {/* 3D Model Export Format Modal */}
        {showExportModal && (
          <div className="fixed inset-0 z-50 bg-black bg-opacity-60 flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white border-4 border-black p-6 sm:p-8 max-w-lg w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] space-y-6 relative">
              
              {/* Modal Header */}
              <div className="flex justify-between items-start border-b-2 border-black pb-4">
                <div>
                  <h2 className="text-2xl font-black uppercase tracking-tight">
                    {exportedFile ? '3D Model Ready' : 'Export 3D Model'}
                  </h2>
                  <p className="text-xs font-bold text-gray-500 uppercase mt-1">
                    {exportedFile ? `Your .${exportedFile.format.toUpperCase()} file is prepared` : 'Choose a standard 3D file format to download'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowExportModal(false); setExportedFile(null); }}
                  disabled={isExporting3D}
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
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                      3D Model Ready!
                    </div>
                    <p className="text-xs font-bold text-gray-700">
                      File: <span className="font-mono bg-white px-2 py-0.5 border border-black font-extrabold text-black">{exportedFile.filename}</span>
                    </p>
                  </div>

                  <div className="space-y-3">
                    {/* Primary Folder Picker / Save Button */}
                    <button
                      type="button"
                      onClick={() => saveWithFolderPicker(exportedFile)}
                      className="w-full py-4 bg-black text-white border-2 border-black font-black uppercase text-xs sm:text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-gray-800 active:translate-y-0.5 transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5 text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                      📁 Select Folder & Save to Computer
                    </button>

                    {/* Direct Anchor Download Link Button */}
                    <a
                      href={exportedFile.blobUrl}
                      download={exportedFile.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full py-3.5 bg-yellow-300 text-black border-2 border-black font-black uppercase text-xs sm:text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-yellow-400 active:translate-y-0.5 transition-all text-center"
                    >
                      ⬇️ Download {exportedFile.filename}
                    </a>

                    {/* Save to Google Drive Button */}
                    <button
                      type="button"
                      onClick={handleDriveLogin}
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
                      <p className="text-emerald-700 text-xs font-bold text-center uppercase">✓ Saved to Google Drive!</p>
                    )}
                    {driveUploadStatus === 'error' && (
                      <p className="text-red-600 text-xs font-bold text-center uppercase">Failed to upload. Try again.</p>
                    )}
                  </div>

                  {/* Clarification Box explaining browser iframe restrictions vs open in new tab */}
                  <div className="bg-amber-50 border-2 border-black p-3 text-xs space-y-1 text-amber-950 font-medium">
                    <p className="font-extrabold uppercase text-[11px] tracking-tight flex items-center gap-1.5 text-amber-900">
                      <span>💡 Browser Folder Picker Tip:</span>
                    </p>
                    <p className="leading-snug">
                      Web browsers block custom folder pickers inside embedded preview windows. If the folder dialog doesn't pop up, click <strong>"⬇️ Download"</strong> above (it saves to your Downloads folder), or open the app in a new browser tab to select any computer folder!
                    </p>
                  </div>

                  <div className="border-t-2 border-black pt-4 flex justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExportedFile(null)}
                      className="px-4 py-2 border-2 border-black font-bold uppercase text-xs hover:bg-gray-100 transition-colors"
                    >
                      ← Export Another Format
                    </button>

                    <button
                      type="button"
                      onClick={() => { setShowExportModal(false); setExportedFile(null); }}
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
                    {[
                      {
                        ext: 'glb',
                        name: 'GLB (.glb)',
                        tag: 'Recommended',
                        desc: 'Binary glTF format with full materials, colors, and instancing. Best for Blender, Unity, Unreal & Web.'
                      },
                      {
                        ext: 'obj',
                        name: 'Wavefront OBJ (.obj)',
                        tag: 'Universal',
                        desc: 'Standard 3D geometry mesh. Widely compatible with Blender, Maya, CAD, and 3D modeling tools.'
                      },
                      {
                        ext: 'ply',
                        name: 'Polygon PLY (.ply)',
                        tag: 'Point Cloud',
                        desc: 'Binary PLY format with per-vertex RGB colors. Great for 3D scanning, point clouds, and mesh viewers.'
                      },
                      {
                        ext: 'stl',
                        name: 'StereoLithography (.stl)',
                        tag: '3D Printing',
                        desc: 'Binary STL geometry file. Ready for 3D printing slicers (Cura, PrusaSlicer, Bambu Studio).'
                      },
                      {
                        ext: 'gltf',
                        name: 'glTF JSON (.gltf)',
                        tag: 'JSON Scene',
                        desc: 'Text-based glTF scene description file with embedded materials and buffers.'
                      },
                      {
                        ext: 'png',
                        name: 'Screenshot (.png)',
                        tag: 'Image',
                        desc: 'Capture a high-quality 2D image of the current 3D viewport.'
                      }
                    ].map((item) => (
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
                          onClick={() => handle3DExport(item.ext)}
                          disabled={isExporting3D}
                          className="px-4 py-2 bg-black text-white border-2 border-black font-bold uppercase text-xs hover:bg-gray-800 disabled:opacity-50 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 whitespace-nowrap flex-shrink-0 self-start sm:self-center"
                        >
                          {isExporting3D && exportingFormat === item.ext ? 'Exporting...' : `Export .${item.ext}`}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Modal Footer */}
                  <div className="border-t-2 border-black pt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowExportModal(false)}
                      disabled={isExporting3D}
                      className="px-5 py-2 border-2 border-black font-bold uppercase text-xs hover:bg-gray-100 transition-colors"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}

            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default App;
