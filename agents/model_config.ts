import { Gemini } from "@google/adk";
import modelConfig from "../config/model.json";

export interface AdkModelSettings {
  model: string;
  vertexai: boolean;
  project?: string;
  location?: string;
  apiKey?: string;
}

export function getAdkModelSettings(
  overrides: Partial<AdkModelSettings> = {},
): AdkModelSettings {
  const configuredModel =
    overrides.model ??
    (process.env.GEMINI_MODEL?.trim() || modelConfig.model.trim() || "gemini-2.5-flash");

  const useVertex =
    overrides.vertexai ?? process.env.GOOGLE_GENAI_USE_VERTEXAI?.trim().toLowerCase() === "true";

  if (useVertex) {
    return {
      model: configuredModel,
      vertexai: true,
      project: overrides.project ?? process.env.GOOGLE_CLOUD_PROJECT?.trim(),
      location: overrides.location ?? (process.env.GOOGLE_CLOUD_LOCATION?.trim() || "us-central1"),
    };
  }

  return {
    model: configuredModel,
    vertexai: false,
    apiKey:
      overrides.apiKey ??
      (process.env.GOOGLE_GENAI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        undefined),
  };
}

export function createAdkModel(overrides: Partial<AdkModelSettings> = {}): Gemini {
  const settings = getAdkModelSettings(overrides);
  if (settings.vertexai) {
    return new Gemini({
      model: settings.model,
      vertexai: true,
      project: settings.project,
      location: settings.location,
    });
  }
  return new Gemini({
    model: settings.model,
    apiKey: settings.apiKey ?? "unconfigured",
  });
}
