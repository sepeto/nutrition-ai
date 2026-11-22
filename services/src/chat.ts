// Historial del chat. La conversación vive en PostgreSQL (no en la sesión del SDK): así el backend
// es sin estado y se puede mover a Cloud Run sin perder contexto.
import { prisma, type ChatMessage } from '@nutrition/database';
import type { AgentStamp, Artifact, ChatMessageDTO } from '@nutrition/shared';
import { emitChange } from './events';

export interface Attachment {
  /** Clave en el almacén de imágenes (p. ej. "2026-11/abc.jpg"). */
  path: string;
  mediaType: string;
}

const toDTO = (m: ChatMessage): ChatMessageDTO => ({
  id: m.id, role: m.role, text: m.text,
  photoUrls: ((m.attachments as Attachment[] | null) ?? []).map((a) => `/api/uploads/${a.path}`),
  artifacts: (m.artifacts as Artifact[] | null) ?? [],
  agents: (m.agents as AgentStamp[] | null) ?? [],
  turnId: m.turnId,
  createdAt: m.createdAt.toISOString(),
});

export async function saveMessage(
  userId: string,
  data: { role: 'USER' | 'ASSISTANT'; text: string; attachments?: Attachment[]; artifacts?: Artifact[]; agents?: AgentStamp[]; turnId?: string },
): Promise<ChatMessageDTO> {
  const m = await prisma.chatMessage.create({ data: { userId, ...data } as never });
  emitChange('chat');
  return toDTO(m);
}

/** Últimos `limit` mensajes en orden cronológico. */
export async function listMessages(userId: string, limit = 60): Promise<ChatMessageDTO[]> {
  const rows = await prisma.chatMessage.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit });
  return rows.reverse().map(toDTO);
}
