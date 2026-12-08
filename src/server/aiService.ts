import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  buildGroundedDataSummary,
  hashSignature,
  runRuleBasedAnalysis,
  type GeneratedRecommendationDraft,
} from '../lib/aiAnalyzer.ts';
import type {
  Department,
  EnergyAlert,
  EnergyReading,
  Organization,
  WastageReport,
} from '../lib/types.ts';

const GeminiRecommendationItemSchema = z.object({
  departmentName: z.string().nullable().optional(),
  problemDetected: z.string().min(10).max(260),
  evidenceFromData: z.string().min(10).max(360),
  possibleReason: z.string().min(10).max(320),
  recommendedAction: z.string().min(10).max(360),
  estimatedSavingsKwh: z.number().min(0).max(1000000),
  estimatedSavingsInr: z.number().min(0).max(100000000),
  confidenceLevel: z.enum(['low', 'medium', 'high']),
  priority: z.enum(['low', 'medium', 'high']),
});

const GeminiResponseSchema = z.array(GeminiRecommendationItemSchema).min(1).max(6);

function hasUsableGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

export async function analyzeEnergyWithGeminiOrFallback(
  org: Organization,
  departments: Department[],
  readings: EnergyReading[],
  alerts: EnergyAlert[],
  wastageReports: WastageReport[]
): Promise<{
  engine: 'gemini_ai' | 'rule_based';
  analyzedAt: string;
  recommendations: GeneratedRecommendationDraft[];
  fallbackReason?: string;
}> {
  const analyzedAt = new Date().toISOString();
  const uniqueDates = new Set(readings.map((r) => r.readingDate));

  // If insufficient historical data, do NOT ask LLM to hallucinate; return deterministic insufficient-data notice
  if (readings.length === 0 || uniqueDates.size < 3 || departments.length === 0) {
    return {
      engine: 'rule_based',
      analyzedAt,
      recommendations: runRuleBasedAnalysis(org, departments, readings, alerts, wastageReports),
    };
  }

  if (!hasUsableGeminiKey()) {
    return {
      engine: 'rule_based',
      analyzedAt,
      recommendations: runRuleBasedAnalysis(org, departments, readings, alerts, wastageReports),
      fallbackReason: 'Gemini API key not configured; used deterministic Rule-Based Energy Engine.',
    };
  }

  const groundedSummary = buildGroundedDataSummary(
    org,
    departments,
    readings,
    alerts,
    wastageReports
  );

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `You are an expert commercial energy auditor analyzing real organization electricity meter data.
STRICT GROUNDING RULES:
1. Analyze ONLY the numbers, departments, alerts, and wastage reports provided in the JSON payload.
2. NEVER invent departments, meter readings, or statistics not directly observed in the payload.
3. NEVER guarantee savings or claim an exact equipment fault based solely on kWh consumption—frame reasons as plausible hypotheses requiring physical verification.
4. Keep estimatedSavingsKwh realistic (<= 35% of the referenced department's monthly usage or organization monthly usage).
5. Return 2 to 5 actionable, high-impact recommendations grounded in actual evidence.`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 14000);

    const apiPromise = ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this organization's actual electricity telemetry and return structured JSON recommendations:\n${JSON.stringify(groundedSummary)}`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              departmentName: {
                type: Type.STRING,
                description: 'Exact department name from the payload, or null for organization-wide.',
              },
              problemDetected: { type: Type.STRING },
              evidenceFromData: { type: Type.STRING },
              possibleReason: { type: Type.STRING },
              recommendedAction: { type: Type.STRING },
              estimatedSavingsKwh: { type: Type.NUMBER },
              estimatedSavingsInr: { type: Type.NUMBER },
              confidenceLevel: { type: Type.STRING },
              priority: { type: Type.STRING },
            },
            required: [
              'problemDetected',
              'evidenceFromData',
              'possibleReason',
              'recommendedAction',
              'estimatedSavingsKwh',
              'estimatedSavingsInr',
              'confidenceLevel',
              'priority',
            ],
          },
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () =>
        reject(new Error('Gemini API request timed out'))
      );
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);
    clearTimeout(timeoutId);

    const rawText = (response.text ?? '[]').trim();
    const parsedJson = JSON.parse(rawText);
    const validated = GeminiResponseSchema.parse(parsedJson);

    const deptByName = new Map(
      departments.map((d) => [d.name.trim().toLowerCase(), d])
    );

    const mapped: GeneratedRecommendationDraft[] = validated.map((item) => {
      const matchedDept = item.departmentName
        ? deptByName.get(item.departmentName.trim().toLowerCase()) ?? null
        : null;
      const safeKwh = Number(Math.min(item.estimatedSavingsKwh, groundedSummary.totalKwh * 0.4).toFixed(1));
      const safeInr = Number((safeKwh * org.defaultRatePerKwh).toFixed(0));

      return {
        departmentId: matchedDept ? matchedDept.id : null,
        departmentName: matchedDept ? matchedDept.name : 'Organization-wide',
        engine: 'gemini_ai',
        problemDetected: item.problemDetected,
        evidenceFromData: item.evidenceFromData,
        possibleReason: item.possibleReason,
        recommendedAction: item.recommendedAction,
        estimatedSavingsKwh: safeKwh,
        estimatedSavingsInr: safeInr,
        confidenceLevel: item.confidenceLevel,
        priority: item.priority,
        signatureHash: hashSignature(
          `gemini:${org.id}:${matchedDept?.id ?? 'org'}:${item.problemDetected.slice(0, 60)}`
        ),
      };
    });

    const seen = new Set<string>();
    const deduped = mapped.filter((m) => {
      if (seen.has(m.signatureHash)) return false;
      seen.add(m.signatureHash);
      return true;
    });

    return {
      engine: 'gemini_ai',
      analyzedAt,
      recommendations: deduped,
    };
  } catch (err) {
    console.warn('Gemini AI analysis fallback triggered:', (err as Error).message);
    return {
      engine: 'rule_based',
      analyzedAt,
      recommendations: runRuleBasedAnalysis(org, departments, readings, alerts, wastageReports),
      fallbackReason: 'Gemini AI temporarily unavailable; generated grounded recommendations using Rule-Based Energy Engine.',
    };
  }
}
