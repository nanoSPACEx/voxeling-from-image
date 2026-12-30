/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { extractHtmlFromText } from "../utils/html";

export const IMAGE_SYSTEM_PROMPT = "Generate an isolated object/scene on a simple background.";
export const VOXEL_PROMPT =
  "I have provided an image. Code a beautiful voxel art scene inspired by this image. Write threejs code as a single-page. MUST expose the scene as `window.__VOXEL_SCENE__ = scene;` and the THREE object as `window.__THREE__ = THREE;`.";

async function extractErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const errorJson = await response.json();
    if (errorJson?.error && typeof errorJson.error === "string") {
      return errorJson.error;
    }
  } catch {
    // Response body was not JSON
  }
  return `${fallback} (HTTP ${response.status})`;
}

export const generateImage = async (
  prompt: string,
  aspectRatio: string = "1:1",
  optimize: boolean = true,
  signal?: AbortSignal
): Promise<string> => {
  const response = await fetch("/api/generate-image", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt,
      aspectRatio,
      optimize,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, "Failed to generate image"));
  }

  const data = await response.json();
  if (!data?.imageUrl || typeof data.imageUrl !== "string") {
    throw new Error("No image returned from generation service.");
  }

  return data.imageUrl;
};

function processSseBlock(
  block: string,
  state: { fullHtml: string },
  onThoughtUpdate?: (thought: string) => void,
  onProgress?: (charCount: number) => void
): void {
  const trimmed = block.trim();
  if (!trimmed) return;

  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of trimmed.split("\n")) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return;

  const rawData = dataLines.join("\n");
  let parsed: { thought?: string; chunk?: string; fullHtml?: string; error?: string };
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return;
  }

  if (eventName === "error") {
    throw new Error(parsed.error || "Generation streaming error.");
  }
  if (eventName === "thought" && parsed.thought && onThoughtUpdate) {
    onThoughtUpdate(parsed.thought);
  } else if (eventName === "chunk" && parsed.chunk) {
    state.fullHtml += parsed.chunk;
    onProgress?.(state.fullHtml.length);
  } else if (eventName === "done" && typeof parsed.fullHtml === "string") {
    state.fullHtml = parsed.fullHtml;
    onProgress?.(state.fullHtml.length);
  }
}

export const generateVoxelScene = async (
  imageBase64: string,
  onThoughtUpdate?: (thought: string) => void,
  signal?: AbortSignal,
  onProgress?: (charCount: number) => void
): Promise<string> => {
  const response = await fetch("/api/generate-voxel", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
    },
    body: JSON.stringify({
      imageBase64,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, "Failed to generate voxel scene"));
  }

  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("text/event-stream") && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const state = { fullHtml: "" };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() || "";

        for (const block of blocks) {
          processSseBlock(block, state, onThoughtUpdate, onProgress);
        }
      }

      // Flush remaining buffered bytes / trailing SSE frame
      buffer += decoder.decode().replace(/\r\n/g, "\n");
      if (buffer.trim()) {
        processSseBlock(buffer, state, onThoughtUpdate, onProgress);
      }
    } finally {
      reader.releaseLock();
    }

    const extracted = extractHtmlFromText(state.fullHtml);
    if (!extracted) {
      throw new Error("Generated scene was incomplete. Please try again.");
    }
    return extracted;
  }

  const data = await response.json();
  if (!data?.fullHtml || typeof data.fullHtml !== "string") {
    throw new Error("No voxel scene returned.");
  }
  const extracted = extractHtmlFromText(data.fullHtml);
  if (!extracted) {
    throw new Error("Generated scene was incomplete. Please try again.");
  }
  return extracted;
};
