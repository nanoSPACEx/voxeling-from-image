import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

const PORT = 3000;

const ALLOWED_ASPECT_RATIOS = new Set(["1:1", "3:4", "4:3", "16:9", "9:16"]);
const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
]);
const MAX_PROMPT_LENGTH = 2000;
const MAX_IMAGE_BASE64_LENGTH = 25 * 1024 * 1024; // ~18MB decoded

export const IMAGE_SYSTEM_PROMPT = "Generate an isolated object/scene on a simple background.";
export const VOXEL_PROMPT =
  "I have provided an image. Code a beautiful voxel art scene inspired by this image. Write threejs code as a single-page. MUST expose the scene as `window.__VOXEL_SCENE__ = scene;` and the THREE object as `window.__THREE__ = THREE;`.";

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not configured.");
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String((err as { message?: string })?.message || "");
  return /ECONNRESET|ETIMEDOUT|UNAVAILABLE|RESOURCE_EXHAUSTED|503|429/i.test(msg);
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        const delayMs = 600 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function parseImagePayload(imageBase64: string): { mimeType: string; base64Data: string } | null {
  const trimmed = imageBase64.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_BASE64_LENGTH) {
    return null;
  }

  const dataUrlMatch = trimmed.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].toLowerCase();
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return null;
    }
    return { mimeType, base64Data: dataUrlMatch[2].replace(/\s+/g, "") };
  }

  // Fallback for raw base64 without data URL prefix
  if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    return { mimeType: "image/jpeg", base64Data: trimmed.replace(/\s+/g, "") };
  }

  return null;
}

function formatApiError(error: unknown, fallback: string): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error || fallback);
  const status = (error as { status?: number })?.status;

  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)) {
    return {
      status: 403,
      message: "API key is missing or invalid. Please verify your key in Settings > Secrets.",
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message: "Rate limit or quota reached. Please wait a moment and try again.",
    };
  }
  if (status === 503 || /UNAVAILABLE|high demand/i.test(rawMessage)) {
    return {
      status: 503,
      message: "The AI model is temporarily busy. Please try again in a few seconds.",
    };
  }
  return {
    status: typeof status === "number" && status >= 400 && status < 600 ? status : 500,
    message: rawMessage || fallback,
  };
}

const VOXEL_PRIMARY_MODEL = "gemini-helium";
const VOXEL_FALLBACK_MODEL = "gemini-3.5-flash-lite";

function isModelOverloadedError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 503) return true;
  const msg = String((err as { message?: string })?.message || "");
  return /503|UNAVAILABLE|high demand/i.test(msg);
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");

  app.use(express.json({ limit: "30mb" }));
  app.use(express.urlencoded({ extended: true, limit: "30mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Server-side Image Generation
  app.post("/api/generate-image", async (req, res) => {
    try {
      const { prompt, aspectRatio = "1:1", optimize = true } = req.body ?? {};

      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ error: "Prompt is required." });
        return;
      }

      const trimmedPrompt = prompt.trim();
      if (trimmedPrompt.length > MAX_PROMPT_LENGTH) {
        res.status(400).json({ error: `Prompt must be under ${MAX_PROMPT_LENGTH} characters.` });
        return;
      }

      const safeAspectRatio =
        typeof aspectRatio === "string" && ALLOWED_ASPECT_RATIOS.has(aspectRatio)
          ? aspectRatio
          : "1:1";

      const finalPrompt = optimize
        ? `${IMAGE_SYSTEM_PROMPT}\n\nSubject: ${trimmedPrompt}`
        : trimmedPrompt;

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-3.1-flash-lite-image",
          contents: {
            parts: [{ text: finalPrompt }],
          },
          config: {
            imageConfig: {
              aspectRatio: safeAspectRatio,
            },
          },
        })
      );

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const imagePart = parts.find((p) => p.inlineData?.data);

      if (imagePart?.inlineData?.data) {
        const mimeType = imagePart.inlineData.mimeType || "image/png";
        const imageUrl = `data:${mimeType};base64,${imagePart.inlineData.data}`;
        res.json({ success: true, imageUrl });
      } else {
        res.status(502).json({ error: "Model did not return image data." });
      }
    } catch (error: unknown) {
      console.error("Server image generation error:", error);
      const { status, message } = formatApiError(error, "Failed to generate image.");
      res.status(status).json({ error: message });
    }
  });

  // Server-side Voxel Scene Generation with SSE Streaming
  app.post("/api/generate-voxel", async (req, res) => {
    let clientDisconnected = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    try {
      const { imageBase64 } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Image data is required." });
        return;
      }

      const parsedImage = parseImagePayload(imageBase64);
      if (!parsedImage) {
        res.status(400).json({
          error: "Invalid or unsupported image payload. Use PNG, JPEG, WEBP, HEIC, or HEIF.",
        });
        return;
      }

      const ai = getGeminiClient();
      const acceptHeader = req.headers.accept || "";
      const isSSE = acceptHeader.includes("text/event-stream");

      const contents = {
        parts: [
          {
            inlineData: {
              mimeType: parsedImage.mimeType,
              data: parsedImage.base64Data,
            },
          },
          {
            text: VOXEL_PROMPT,
          },
        ],
      };

      const openVoxelStream = async () => {
        try {
          return await ai.models.generateContentStream({
            model: VOXEL_PRIMARY_MODEL,
            contents,
            config: {
              thinkingConfig: {
                thinkingLevel: "LOW",
                includeThoughts: true,
              } as Record<string, unknown>,
            },
          });
        } catch (primaryErr) {
          if (isModelOverloadedError(primaryErr)) {
            console.warn(
              `${VOXEL_PRIMARY_MODEL} overloaded (503), falling back to ${VOXEL_FALLBACK_MODEL}`
            );
            return await withRetry(() =>
              ai.models.generateContentStream({
                model: VOXEL_FALLBACK_MODEL,
                contents,
              })
            );
          }
          throw primaryErr;
        }
      };

      if (isSSE) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.write(": connected\n\n");

        heartbeatTimer = setInterval(() => {
          if (!clientDisconnected && !res.writableEnded) {
            res.write(": keepalive\n\n");
          }
        }, 5000);

        const stream = await openVoxelStream();
        if (clientDisconnected) return;

        let fullHtml = "";

        for await (const chunk of stream) {
          if (clientDisconnected || res.writableEnded) break;

          const parts = chunk.candidates?.[0]?.content?.parts;
          if (!parts) continue;

          for (const part of parts) {
            const p = part as { thought?: boolean; text?: string };
            if (!p.text) continue;

            if (p.thought) {
              res.write(`event: thought\ndata: ${JSON.stringify({ thought: p.text })}\n\n`);
            } else {
              fullHtml += p.text;
              res.write(`event: chunk\ndata: ${JSON.stringify({ chunk: p.text })}\n\n`);
            }
          }
        }

        if (!clientDisconnected && !res.writableEnded) {
          res.write(`event: done\ndata: ${JSON.stringify({ fullHtml })}\n\n`);
          res.end();
        }
      } else {
        const generateOnce = async () => {
          try {
            return await ai.models.generateContent({
              model: VOXEL_PRIMARY_MODEL,
              contents,
              config: {
                thinkingConfig: { thinkingLevel: "LOW" } as Record<string, unknown>,
              },
            });
          } catch (primaryErr) {
            if (isModelOverloadedError(primaryErr)) {
              return await withRetry(() =>
                ai.models.generateContent({
                  model: VOXEL_FALLBACK_MODEL,
                  contents,
                })
              );
            }
            throw primaryErr;
          }
        };

        const response = await generateOnce();
        const parts = response.candidates?.[0]?.content?.parts ?? [];
        const text = parts
          .filter((p) => !(p as { thought?: boolean }).thought && typeof p.text === "string")
          .map((p) => p.text)
          .join("");
        res.json({ success: true, fullHtml: text });
      }
    } catch (error: unknown) {
      console.error("Server voxel generation error:", error);
      const { status, message } = formatApiError(error, "Failed to generate voxel scene.");
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      } else if (!clientDisconnected && !res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    } finally {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
      }
    }
  });

  // Return JSON for unknown /api routes instead of falling through to SPA HTML
  app.all("/api/{*path}", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // Vite middleware for development or static serving for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: "0.0.0.0", port: PORT },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { maxAge: "1h" }));
    app.get("*all", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
