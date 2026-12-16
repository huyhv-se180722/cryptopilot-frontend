/**
 * The models of the AI chat an administrator may choose (SCR-42, UC-50),
 * as `cryptopilot.ai.assistant.models` of the backend names them. The
 * backend refuses any other, so a new one is added there first.
 */
export const CHAT_MODELS = [
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite' },
  { id: 'claude-haiku-5.5', name: 'Claude Haiku 5.5' },
] as const;

/** What the free keys answer with when both paid models fail. */
const FREE_MODEL_NAME = CHAT_MODELS[0].name;

export interface RunStep {
  name: string;
  role: 'primary' | 'backup' | 'lastResort';
}

export function isOffered(modelId: string): boolean {
  return CHAT_MODELS.some((model) => model.id === modelId);
}

/** The name people know, or the id of a model that is not offered. */
export function modelName(modelId: string): string {
  return CHAT_MODELS.find((model) => model.id === modelId)?.name ?? modelId;
}

/**
 * The order a question tries the models in: the chosen one, the other
 * paid one, then the free keys. The AI Service applies it; a model that
 * is not offered leaves the list in its own order, as it does there.
 */
export function runOrder(modelId: string): readonly RunStep[] {
  const chosen = CHAT_MODELS.filter((model) => model.id === modelId);
  const others = CHAT_MODELS.filter((model) => model.id !== modelId);
  const paid = [...chosen, ...others].map((model, index): RunStep => ({
    name: model.name,
    role: index === 0 ? 'primary' : 'backup',
  }));
  return [...paid, { name: FREE_MODEL_NAME, role: 'lastResort' }];
}
