// API pública de la capa de servicios (lógica de negocio determinista).
// La consumen la API HTTP y las herramientas de los agentes; es la única capa que toca la base de datos.
export * as nutrition from './nutrition';
export * as catalog from './catalog';
export * as foods from './foods';
export * as research from './research';
export * as meals from './meals';
export * as usual from './usual';
export * as exercise from './exercise';
export * as workouts from './workouts';
export * as routines from './routines';
export * as summaries from './summaries';
export * as users from './users';
export * as auth from './auth';
export * as profile from './profile';
export { AuthError, type SessionUser } from './auth';
export * as learning from './learning';
export * as settings from './settings';
export * as chat from './chat';
export * as runs from './runs';
export * as steps from './steps';
export type { StepRecord } from './steps';
export * as usage from './usage';
export * as time from './time';
export { NotFoundError } from './meals';
export { onChange, emitChange, type DataChange } from './events';
export { createImageStorage, isSupportedImage, type ImageStorage } from './storage';
export { createSpeechToText, DEBUG_FILE_RE, isSupportedAudio, mockSpeechToText, MAX_AUDIO_BYTES, SpeechError, voiceDebugDir, type SpeechToText, type Transcription } from './speech';
export * as portions from './portions';
