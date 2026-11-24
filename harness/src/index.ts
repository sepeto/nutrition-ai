// API pública del harness. La API HTTP solo conoce estas funciones: no sabe nada del Agent SDK.
export { runChatTurn, type ChatTurnInput, type ChatTurnResult, type TurnPhoto } from './chatTurn';
export { maybeRunLearningPass } from './learningPass';
export { describeHarness } from './describe';
export { LEARNED_RULES_DIR, PROJECT_ROOT, agentMode } from './config';
export { traceBaseUrl, flushTraces } from './observability/tracer';
export { setHarnessLogger } from './log';
