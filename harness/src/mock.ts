// Modo simulado (AGENT_MODE=mock): mismo contrato que el turno real, sin llamar a Claude.
// Sirve para tests de integración y para trabajar en la interfaz sin gastar tokens.
import { randomUUID } from 'node:crypto';
import { catalog, meals, runs } from '@nutrition/services';
import type { Artifact } from '@nutrition/shared';
import type { ChatTurnInput, ChatTurnResult } from './chatTurn';

const ATE = /\b(he comido|comí|he desayunado|desayun[eé]|he cenado|cen[eé]|me he tomado|he tomado)\b/i;

export async function mockChatTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
  const turnId = randomUUID();
  const artifacts: Artifact[] = [];
  let text = '[simulado] Te leo. En modo real aquí responde Claude con tus datos.';

  if (input.photos.length || ATE.test(input.text)) {
    input.onStatus?.('food-vision', 'trabajando');
    const [chicken] = await catalog.searchLocal('pechuga de pollo a la plancha');
    const [rice] = await catalog.searchLocal('arroz blanco cocido');
    const meal = await meals.logMeal(input.userId, {
      name: 'Pollo con arroz (simulado)', type: 'LUNCH', source: input.photos.length ? 'PHOTO' : 'TEXT',
      photoPath: input.photos[0]?.key, confidence: 0.5, clientRequestId: `${turnId}:mock`,
      items: [{ foodId: chicken!.id, grams: 150, confidence: 0.5 }, { foodId: rice!.id, grams: 200, confidence: 0.5 }],
    });
    const artifact: Artifact = { type: 'meal', mealId: meal.id };
    artifacts.push(artifact);
    input.onArtifact?.(artifact);
    text = `[simulado] Registrado: ${meal.name}, ${Math.round(meal.totals.kcal)} kcal.`;
  }
  await runs.recordRun({ turnId, userId: input.userId, agent: 'orchestrator', model: 'mock', inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0, latencyMs: 1, inputSummary: input.text, outputSummary: text });
  return { turnId, text, artifacts, agents: [{ agent: 'orchestrator', model: 'mock' }], ok: true };
}
