import * as cocoSsd from "@tensorflow-models/coco-ssd";
import * as tf from "@tensorflow/tfjs";
import Tesseract from "tesseract.js";
import type {
  DetectionResult,
  AnalysisReport,
  AiOriginVerdict,
  QualityCheckResult,
  AnalysisPreferences,
  QualityCheckId
} from "../types";

type OcrWord = {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
};

type OcrPageLike = {
  words?: Array<{
    text?: string;
    confidence?: number;
    bbox?: {
      x0?: number;
      y0?: number;
      x1?: number;
      y1?: number;
    };
  }>;
  blocks?: Array<{
    paragraphs?: Array<{
      lines?: Array<{
        words?: Array<{
          text?: string;
          confidence?: number;
          bbox?: {
            x0?: number;
            y0?: number;
            x1?: number;
            y1?: number;
          };
        }>;
      }>;
    }>;
  }>;
  text?: string;
};

type OcrAnalysis = {
  text: string;
  words: OcrWord[];
  meanConfidence: number;
  coveredAreaRatio: number;
};

type GrayImage = {
  width: number;
  height: number;
  gray: Float32Array;
};

const DETECTION_CONFIDENCE_THRESHOLD = 0.45;

const CHECK_WEIGHTS: Record<QualityCheckResult["id"], number> = {
  blur: 20,
  resolution: 15,
  "text-density": 15,
  "background-clutter": 15,
  centering: 15,
  "single-object": 10,
  "ai-origin": 10
};

const DEFAULT_PREFERENCES: AnalysisPreferences = {
  minWidth: 1000,
  minHeight: 1000,
  blurPassThreshold: 140,
  maxTextAreaPercent: 15,
  maxBackgroundClutterPercent: 18,
  maxCenterOffsetPercent: 18,
  expectedObjectCount: 1,
  maxAiGeneratedPercent: 50,
  enabledChecks: {
    blur: true,
    resolution: true,
    "text-density": true,
    "background-clutter": true,
    centering: true,
    "single-object": true,
    "ai-origin": true
  }
};

export class AIService {
  private static modelPromise: Promise<cocoSsd.ObjectDetection> | null = null;

  static getDefaultPreferences(): AnalysisPreferences {
    return {
      ...DEFAULT_PREFERENCES,
      enabledChecks: { ...DEFAULT_PREFERENCES.enabledChecks }
    };
  }

  private static normalizePreferences(preferences?: AnalysisPreferences): AnalysisPreferences {
    const base = this.getDefaultPreferences();
    if (!preferences) {
      return base;
    }

    const mergedEnabledChecks: Record<QualityCheckId, boolean> = {
      ...base.enabledChecks,
      ...preferences.enabledChecks
    };

    return {
      minWidth: Math.max(200, Math.round(preferences.minWidth || base.minWidth)),
      minHeight: Math.max(200, Math.round(preferences.minHeight || base.minHeight)),
      blurPassThreshold: Math.max(20, preferences.blurPassThreshold || base.blurPassThreshold),
      maxTextAreaPercent: Math.min(
        95,
        Math.max(1, preferences.maxTextAreaPercent || base.maxTextAreaPercent)
      ),
      maxBackgroundClutterPercent: Math.min(
        95,
        Math.max(1, preferences.maxBackgroundClutterPercent || base.maxBackgroundClutterPercent)
      ),
      maxCenterOffsetPercent: Math.min(
        95,
        Math.max(1, preferences.maxCenterOffsetPercent || base.maxCenterOffsetPercent)
      ),
      expectedObjectCount: Math.min(
        10,
        Math.max(1, Math.round(preferences.expectedObjectCount || base.expectedObjectCount))
      ),
      maxAiGeneratedPercent: Math.min(
        95,
        Math.max(5, preferences.maxAiGeneratedPercent || base.maxAiGeneratedPercent)
      ),
      enabledChecks: mergedEnabledChecks
    };
  }

  private static clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
  }

  private static toPercent(value: number): number {
    return Math.round(this.clamp01(value) * 100);
  }

  private static getCanvasContext(width: number, height: number): CanvasRenderingContext2D {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      throw new Error("2D canvas context is unavailable in this browser.");
    }

    return context;
  }

  private static buildGrayImage(image: HTMLImageElement, maxSide = 720): GrayImage {
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(16, Math.round(sourceWidth * scale));
    const height = Math.max(16, Math.round(sourceHeight * scale));

    const context = this.getCanvasContext(width, height);
    context.drawImage(image, 0, 0, width, height);

    const { data } = context.getImageData(0, 0, width, height);
    const gray = new Float32Array(width * height);

    for (let i = 0, px = 0; i < data.length; i += 4, px += 1) {
      gray[px] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }

    return { width, height, gray };
  }

  private static laplacianVariance(grayImage: GrayImage): number {
    const { width, height, gray } = grayImage;
    let sum = 0;
    let sumSq = 0;
    let count = 0;

    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const idx = y * width + x;
        const lap =
          gray[idx - 1] +
          gray[idx + 1] +
          gray[idx - width] +
          gray[idx + width] -
          4 * gray[idx];

        sum += lap;
        sumSq += lap * lap;
        count += 1;
      }
    }

    if (count === 0) return 0;
    const mean = sum / count;
    return sumSq / count - mean * mean;
  }

  private static backgroundEdgeDensity(
    grayImage: GrayImage,
    primaryBbox: [number, number, number, number] | null,
    imageWidth: number,
    imageHeight: number
  ): number {
    const { width, height, gray } = grayImage;
    const scaleX = width / imageWidth;
    const scaleY = height / imageHeight;

    let objectLeft = Number.POSITIVE_INFINITY;
    let objectTop = Number.POSITIVE_INFINITY;
    let objectRight = Number.NEGATIVE_INFINITY;
    let objectBottom = Number.NEGATIVE_INFINITY;

    if (primaryBbox) {
      const [x, y, w, h] = primaryBbox;
      const padX = w * 0.04;
      const padY = h * 0.04;
      objectLeft = (x - padX) * scaleX;
      objectTop = (y - padY) * scaleY;
      objectRight = (x + w + padX) * scaleX;
      objectBottom = (y + h + padY) * scaleY;
    }

    let edgePixels = 0;
    let sampledPixels = 0;

    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const insideObject =
          x >= objectLeft &&
          x <= objectRight &&
          y >= objectTop &&
          y <= objectBottom;

        if (insideObject) {
          continue;
        }

        const idx = y * width + x;
        const gradX = Math.abs(gray[idx + 1] - gray[idx - 1]);
        const gradY = Math.abs(gray[idx + width] - gray[idx - width]);
        const grad = gradX + gradY;

        if (grad > 34) {
          edgePixels += 1;
        }

        sampledPixels += 1;
      }
    }

    if (sampledPixels === 0) return 1;
    return edgePixels / sampledPixels;
  }

  private static centeredDistance(
    primaryBbox: [number, number, number, number] | null,
    imageWidth: number,
    imageHeight: number
  ): number {
    if (!primaryBbox) {
      return 1;
    }

    const [x, y, width, height] = primaryBbox;
    const objectCenterX = x + width / 2;
    const objectCenterY = y + height / 2;
    const frameCenterX = imageWidth / 2;
    const frameCenterY = imageHeight / 2;

    const dx = objectCenterX - frameCenterX;
    const dy = objectCenterY - frameCenterY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const halfDiagonal = Math.sqrt(imageWidth * imageWidth + imageHeight * imageHeight) / 2;

    if (halfDiagonal === 0) return 1;
    return distance / halfDiagonal;
  }

  private static flattenWords(page: OcrPageLike): OcrWord[] {
    const words: OcrWord[] = [];

    for (const word of page.words ?? []) {
      const text = word.text?.trim() ?? "";
      const bbox = word.bbox;

      if (!text || !bbox) {
        continue;
      }

      words.push({
        text,
        confidence: word.confidence ?? 0,
        bbox: {
          x0: bbox.x0 ?? 0,
          y0: bbox.y0 ?? 0,
          x1: bbox.x1 ?? 0,
          y1: bbox.y1 ?? 0
        }
      });
    }

    if (words.length > 0) {
      return words;
    }

    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            const text = word.text?.trim() ?? "";
            const bbox = word.bbox;

            if (!text || !bbox) {
              continue;
            }

            words.push({
              text,
              confidence: word.confidence ?? 0,
              bbox: {
                x0: bbox.x0 ?? 0,
                y0: bbox.y0 ?? 0,
                x1: bbox.x1 ?? 0,
                y1: bbox.y1 ?? 0
              }
            });
          }
        }
      }
    }

    return words;
  }

  private static textCoverageRatio(words: OcrWord[], width: number, height: number): number {
    const totalArea = width * height;
    if (!totalArea) return 0;

    let textArea = 0;
    for (const word of words) {
      const boxWidth = Math.max(0, word.bbox.x1 - word.bbox.x0);
      const boxHeight = Math.max(0, word.bbox.y1 - word.bbox.y0);
      textArea += boxWidth * boxHeight;
    }

    return this.clamp01(textArea / totalArea);
  }

  private static async extractTextWithMeta(image: HTMLImageElement): Promise<OcrAnalysis> {
    const result = await Tesseract.recognize(image, "eng");
    const page = result.data as unknown as OcrPageLike;
    const words = this.flattenWords(page);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const coveredAreaRatio = this.textCoverageRatio(words, width, height);

    const meanConfidence =
      words.length > 0
        ? words.reduce((sum, word) => sum + word.confidence, 0) / words.length
        : 0;

    return {
      text: (page.text ?? "").trim(),
      words,
      meanConfidence,
      coveredAreaRatio
    };
  }

  private static async getModel(): Promise<cocoSsd.ObjectDetection> {
    await tf.ready();
    if (!this.modelPromise) {
      this.modelPromise = cocoSsd.load();
    }
    return this.modelPromise;
  }

  static async detectObjects(image: HTMLImageElement): Promise<DetectionResult[]> {
    const model = await this.getModel();
    const predictions = await model.detect(image);

    return predictions
      .map((prediction) => ({
        class: prediction.class,
        score: prediction.score,
        bbox: prediction.bbox as [number, number, number, number]
      }))
      .sort((a, b) => b.score - a.score);
  }

  private static async estimateAiGeneratedLikelihood(
    file: File | null,
    ocr: OcrAnalysis
  ): Promise<{ likelihood: number; evidence: string[] }> {
    let likelihood = 0.18;
    const evidence: string[] = [];

    if (file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const asciiSample = new TextDecoder("latin1").decode(bytes).toLowerCase();

      const aiKeywords = [
        "stable diffusion",
        "midjourney",
        "dall-e",
        "firefly",
        "comfyui",
        "automatic1111",
        "invokeai",
        "generated by ai",
        "content credentials"
      ];

      const cameraKeywords = [
        "exif",
        "canon",
        "nikon",
        "iphone",
        "samsung",
        "fujifilm",
        "sony",
        "pixel",
        "leica"
      ];

      const aiKeyword = aiKeywords.find((keyword) => asciiSample.includes(keyword));
      if (aiKeyword) {
        likelihood += 0.55;
        evidence.push(`Metadata includes "${aiKeyword}".`);
      }

      const cameraKeyword = cameraKeywords.find((keyword) => asciiSample.includes(keyword));
      if (cameraKeyword) {
        likelihood -= 0.14;
        evidence.push(`Camera-style metadata includes "${cameraKeyword}".`);
      } else {
        likelihood += 0.1;
        evidence.push("No camera EXIF signature detected.");
      }
    }

    if (ocr.words.length >= 6 && ocr.meanConfidence < 55) {
      likelihood += 0.14;
      evidence.push("OCR confidence is low for detected words.");
    }

    if (ocr.coveredAreaRatio > 0.24 && ocr.meanConfidence < 65) {
      likelihood += 0.1;
      evidence.push("Large text area with low confidence can indicate synthetic rendering.");
    }

    if (evidence.length === 0) {
      evidence.push("No strong AI-specific signatures were detected.");
    }

    return { likelihood: this.clamp01(likelihood), evidence };
  }

  static async analyzeImage(
    image: HTMLImageElement,
    file: File | null = null,
    preferences?: AnalysisPreferences
  ): Promise<AnalysisReport> {
    const criteria = this.normalizePreferences(preferences);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const grayImage = this.buildGrayImage(image);
    const textAreaPassThreshold = criteria.maxTextAreaPercent / 100;
    const textAreaHardFail = Math.min(0.99, textAreaPassThreshold * 2.2);
    const clutterPassThreshold = criteria.maxBackgroundClutterPercent / 100;
    const clutterHardFail = Math.min(0.99, clutterPassThreshold * 2.2);
    const centerPassThreshold = criteria.maxCenterOffsetPercent / 100;
    const centerHardFail = Math.min(0.99, centerPassThreshold * 2.2);
    const aiPassLikelihood = criteria.maxAiGeneratedPercent / 100;
    const aiHardFail = Math.min(0.99, aiPassLikelihood + 0.35);
    const blurBestThreshold = Math.max(criteria.blurPassThreshold * 2, criteria.blurPassThreshold + 90);

    const [objects, ocr] = await Promise.all([
      this.detectObjects(image),
      this.extractTextWithMeta(image)
    ]);

    const primaryObject = objects[0] ?? null;
    const confidentObjects = objects.filter((object) => object.score >= DETECTION_CONFIDENCE_THRESHOLD);
    const blurVariance = this.laplacianVariance(grayImage);
    const backgroundClutter = this.backgroundEdgeDensity(
      grayImage,
      primaryObject?.bbox ?? null,
      width,
      height
    );
    const centerDistance = this.centeredDistance(primaryObject?.bbox ?? null, width, height);

    const aiOrigin = await this.estimateAiGeneratedLikelihood(file, ocr);

    const allChecks: QualityCheckResult[] = [
      {
        id: "blur",
        label: "Is image blurry?",
        passed: blurVariance >= criteria.blurPassThreshold,
        score: this.toPercent(blurVariance / blurBestThreshold),
        value: `Laplacian variance ${Math.round(blurVariance)}`,
        reason:
          blurVariance >= criteria.blurPassThreshold
            ? "Edge detail is strong enough to pass blur screening."
            : `Edge detail is below your threshold (${Math.round(criteria.blurPassThreshold)}).`,
        weight: CHECK_WEIGHTS.blur
      },
      {
        id: "resolution",
        label: "Is resolution acceptable?",
        passed: width >= criteria.minWidth && height >= criteria.minHeight,
        score: this.toPercent(Math.min(width / criteria.minWidth, height / criteria.minHeight)),
        value: `${width} x ${height}px`,
        reason:
          width >= criteria.minWidth && height >= criteria.minHeight
            ? "Resolution meets minimum product-image requirements."
            : `Your minimum requirement is ${criteria.minWidth} x ${criteria.minHeight}px.`,
        weight: CHECK_WEIGHTS.resolution
      },
      {
        id: "text-density",
        label: "Contains too much text?",
        passed: ocr.coveredAreaRatio <= textAreaPassThreshold,
        score: this.toPercent(1 - ocr.coveredAreaRatio / textAreaHardFail),
        value: `${Math.round(ocr.coveredAreaRatio * 100)}% of image area`,
        reason:
          ocr.coveredAreaRatio <= textAreaPassThreshold
            ? "Text coverage is within acceptable limits."
            : `Text exceeds your limit (${criteria.maxTextAreaPercent}%).`,
        weight: CHECK_WEIGHTS["text-density"]
      },
      {
        id: "background-clutter",
        label: "Background clutter?",
        passed: backgroundClutter <= clutterPassThreshold,
        score: this.toPercent(1 - backgroundClutter / clutterHardFail),
        value: `${Math.round(backgroundClutter * 100)}% edge density`,
        reason:
          backgroundClutter <= clutterPassThreshold
            ? "Background appears clean relative to subject detail."
            : `Background clutter exceeds your limit (${criteria.maxBackgroundClutterPercent}%).`,
        weight: CHECK_WEIGHTS["background-clutter"]
      },
      {
        id: "centering",
        label: "Objects centered?",
        passed: primaryObject ? centerDistance <= centerPassThreshold : false,
        score: this.toPercent(primaryObject ? 1 - centerDistance / centerHardFail : 0.35),
        value: primaryObject
          ? `${Math.round(centerDistance * 100)}% from center`
          : "No clear primary object",
        reason: primaryObject
          ? centerDistance <= centerPassThreshold
            ? "Primary detected object is well centered."
            : `Primary object is outside your center offset limit (${criteria.maxCenterOffsetPercent}%).`
          : "Centering cannot be validated without a detected primary object.",
        weight: CHECK_WEIGHTS.centering
      },
      {
        id: "single-object",
        label: "Multiple objects instead of one?",
        passed: confidentObjects.length === criteria.expectedObjectCount,
        score:
          confidentObjects.length === criteria.expectedObjectCount
            ? 100
            : this.toPercent(
                confidentObjects.length === 0
                  ? 0.25
                  : 1 - Math.abs(confidentObjects.length - criteria.expectedObjectCount) * 0.35
              ),
        value: `${confidentObjects.length} confident object(s)`,
        reason:
          confidentObjects.length === criteria.expectedObjectCount
            ? `Detected object count matches your expected value (${criteria.expectedObjectCount}).`
            : confidentObjects.length === 0
              ? "No confident product object was detected."
              : `Detected ${confidentObjects.length} object(s), expected ${criteria.expectedObjectCount}.`,
        weight: CHECK_WEIGHTS["single-object"]
      },
      {
        id: "ai-origin",
        label: "Is image AI-generated?",
        passed: aiOrigin.likelihood <= aiPassLikelihood,
        score: this.toPercent(1 - aiOrigin.likelihood / aiHardFail),
        value: `${Math.round(aiOrigin.likelihood * 100)}% likely AI-generated`,
        reason: `${aiOrigin.evidence.join(" ")} Pass threshold: ${criteria.maxAiGeneratedPercent}% AI likelihood. This is an estimate, not proof.`,
        weight: CHECK_WEIGHTS["ai-origin"]
      }
    ];

    const checks = allChecks.filter((check) => criteria.enabledChecks[check.id]);
    const totalWeight = checks.reduce((sum, check) => sum + check.weight, 0);
    const weightedScore =
      totalWeight === 0
        ? 0
        : checks.reduce((sum, check) => sum + (check.score / 100) * check.weight, 0) / totalWeight;
    const qualityScore = Math.round(weightedScore * 100);

    let aiOriginVerdict: AiOriginVerdict = "likely-authentic";
    if (aiOrigin.likelihood >= Math.max(0.65, aiPassLikelihood + 0.2)) {
      aiOriginVerdict = "likely-ai-generated";
    } else if (aiOrigin.likelihood >= Math.max(0.4, aiPassLikelihood)) {
      aiOriginVerdict = "inconclusive";
    }

    return {
      width,
      height,
      qualityScore,
      aiGeneratedLikelihood: Math.round(aiOrigin.likelihood * 100),
      aiOriginVerdict,
      checks,
      objects,
      extractedText: ocr.text
    };
  }
}
