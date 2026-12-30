/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EXAMPLES, type Example, type UserContent } from '../types';

interface TileSelectorProps {
  selectedTile: number | 'user' | null;
  userContent: UserContent | null;
  showGenerator: boolean;
  isLoading: boolean;
  onExampleClick: (example: Example, index: number) => void;
  onUserTileClick: () => void;
}

export const TileSelector: React.FC<TileSelectorProps> = React.memo(
  ({
    selectedTile,
    userContent,
    showGenerator,
    isLoading,
    onExampleClick,
    onUserTileClick,
  }) => {
    return (
      <div className="grid grid-cols-4 gap-4 w-full">
        {EXAMPLES.map((ex, idx) => (
          <button
            key={ex.html}
            type="button"
            onClick={() => onExampleClick(ex, idx)}
            disabled={isLoading}
            aria-label={`Load Example ${idx + 1}`}
            aria-pressed={selectedTile === idx}
            className={`aspect-square relative overflow-hidden group focus:outline-none disabled:opacity-50 cursor-pointer bg-gray-100 transition-all duration-200
              border-2 border-black
              active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:scale-100
              ${
                selectedTile === idx
                  ? 'scale-[1.02] shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] -translate-y-1'
                  : 'hover:border-gray-600 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'
              }
            `}
            title="Click to view example scene"
          >
            <img
              src={ex.img}
              alt={`Example ${idx + 1}`}
              className="w-full h-full object-cover"
              loading="lazy"
            />
            {selectedTile !== idx && (
              <div className="absolute inset-0 bg-white bg-opacity-40 group-hover:bg-opacity-0 transition-all duration-200" />
            )}
          </button>
        ))}

        {/* User Generate / Generated Tile */}
        <button
          type="button"
          onClick={onUserTileClick}
          disabled={isLoading}
          aria-label="Generate new scene"
          aria-pressed={selectedTile === 'user'}
          className={`aspect-square flex flex-col items-center justify-center transition-all duration-200 focus:outline-none disabled:opacity-50 group overflow-hidden relative border-2 border-black
            active:translate-y-0 active:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:scale-100
            ${
              selectedTile === 'user'
                ? 'scale-[1.02] -translate-y-1'
                : 'hover:border-gray-600 hover:-translate-y-1 hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'
            }
            ${
              !userContent && !showGenerator
                ? 'bg-white text-black hover:bg-gray-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
                : 'bg-white'
            }
            ${
              showGenerator && selectedTile === 'user'
                ? 'bg-black text-white shadow-[4px_4px_0px_0px_#888]'
                : selectedTile === 'user'
                  ? 'shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'
                  : 'shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
            }
          `}
          title={userContent ? 'View Generated Image' : 'Generate New Image'}
        >
          {userContent ? (
            <>
              <img
                src={userContent.image}
                alt="My Generation"
                className="w-full h-full object-cover"
              />
              {selectedTile !== 'user' && (
                <div className="absolute inset-0 bg-black bg-opacity-30 flex items-center justify-center group-hover:bg-opacity-50 transition-all">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={3}
                    stroke="currentColor"
                    className="w-12 h-12 text-white drop-shadow-md"
                  >
                    <path strokeLinecap="square" strokeLinejoin="miter" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                </div>
              )}
              {selectedTile === 'user' && showGenerator && (
                <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center">
                  <span className="text-white font-bold uppercase text-sm">Editing</span>
                </div>
              )}
            </>
          ) : (
            <>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
                className={`w-10 h-10 transition-transform duration-300 ${
                  showGenerator ? 'rotate-45' : 'group-hover:scale-110'
                }`}
              >
                <path strokeLinecap="square" strokeLinejoin="miter" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span className="text-xs font-bold uppercase mt-2">
                {showGenerator ? 'Close' : 'Generate'}
              </span>
            </>
          )}
        </button>
      </div>
    );
  }
);

TileSelector.displayName = 'TileSelector';
