import modelConfig from "../../config/model.json";

/**
 * The model id comes from the environment first, so a deployment can change it
 * without a rebuild. `config/model.json` is the fallback.
 */
export function getModelConfig() {
  const model = (process.env.GEMINI_MODEL_ID?.trim() || modelConfig.model).trim();
  if (!model) {
    throw new Error("GEMINI_MODEL is not configured: set GEMINI_MODEL_ID or config/model.json model");
  }

  return { ...modelConfig, model };
}
