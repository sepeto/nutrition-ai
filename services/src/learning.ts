// Aprendizaje progresivo. El Learning Agent PROPONE; solo el usuario ACEPTA. Dos tipos de regla:
// · FOOD (sobre un alimento o plato): al aceptarla se escribe como Markdown en las reglas aprendidas del harness,
//   que el SDK carga para TODOS los usuarios (nunca en las reglas fundamentales).
// · PERSONAL (hábito o gusto de un usuario): solo queda en la base de datos y le llega a él por get_profile.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prisma, type LearningRecord } from '@nutrition/database';
import { LearningProposalSchema, type LearningDTO, type LearningProposal } from '@nutrition/shared';
import { emitChange } from './events';
import { NotFoundError } from './meals';

const toDTO = (l: LearningRecord): LearningDTO => ({
  id: l.id, title: l.title, rule: l.rule, evidence: l.evidence, confidence: l.confidence, status: l.status, scope: l.scope, createdAt: l.createdAt.toISOString(),
});

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/** Correcciones que el Learning Agent aún no ha estudiado. */
export async function pendingCorrections(userId: string) {
  const rows = await prisma.mealCorrection.findMany({
    where: { userId, learnedAt: null }, orderBy: { createdAt: 'asc' }, take: 50, include: { meal: { select: { name: true, type: true, localDate: true } } },
  });
  return rows.map((c) => ({ id: c.id, date: c.meal.localDate, meal: c.meal.name, mealType: c.meal.type, field: c.field, before: c.oldValue, after: c.newValue, origin: c.origin }));
}

export async function markCorrectionsLearned(userId: string, ids: string[]): Promise<void> {
  await prisma.mealCorrection.updateMany({ where: { userId, id: { in: ids } }, data: { learnedAt: new Date() } });
}

/** Alta de una propuesta. Si ya hay una igual (mismo título) pendiente o aceptada, no se duplica. */
export async function proposeLearning(userId: string, raw: LearningProposal): Promise<LearningDTO> {
  const p = LearningProposalSchema.parse(raw);
  const dup = await prisma.learningRecord.findFirst({ where: { userId, title: p.title, status: { in: ['PROPOSED', 'ACCEPTED'] } } });
  if (dup) return toDTO(dup);
  const created = await prisma.learningRecord.create({ data: { userId, ...p } });
  emitChange('learnings');
  return toDTO(created);
}

export async function listLearnings(userId: string, status?: 'PROPOSED' | 'ACCEPTED' | 'REJECTED'): Promise<LearningDTO[]> {
  const rows = await prisma.learningRecord.findMany({ where: { userId, status }, orderBy: { createdAt: 'desc' }, take: 100 });
  return rows.map(toDTO);
}

export async function getLearning(userId: string, id: string): Promise<LearningDTO> {
  const l = await prisma.learningRecord.findFirst({ where: { id, userId } });
  if (!l) throw new NotFoundError('Aprendizaje no encontrado');
  return toDTO(l);
}

/**
 * Decisión del usuario. Aceptar una regla FOOD escribe `<learnedRulesDir>/<slug>.md`; el SDK la cargará como regla
 * del proyecto en el siguiente turno. Una PERSONAL solo cambia de estado. Rechazar sirve de señal al agente.
 */
export async function decideLearning(userId: string, id: string, accept: boolean, learnedRulesDir: string, opts: { isAdmin?: boolean } = {}): Promise<LearningDTO> {
  let l = await prisma.learningRecord.findFirst({ where: { id, userId } });
  if (!l) throw new NotFoundError('Aprendizaje no encontrado');
  if (l.status !== 'PROPOSED') return toDTO(l);
  // Una regla FOOD entra en el contexto de los agentes de TODOS los usuarios: solo la puede activar el administrador.
  // Si la acepta otro usuario, se queda como regla personal suya (solo le afecta a él).
  if (accept && l.scope === 'FOOD' && opts.isAdmin === false) l = await prisma.learningRecord.update({ where: { id }, data: { scope: 'PERSONAL' } });
  let rulePath: string | null = null;
  if (accept && l.scope === 'FOOD') {
    await mkdir(learnedRulesDir, { recursive: true });
    rulePath = path.join(learnedRulesDir, `${slug(l.title)}-${l.id.slice(-6)}.md`);
    const md = `# ${l.title}\n\n${l.rule}\n\n<!-- Regla aprendida. Validada por el usuario el ${new Date().toISOString().slice(0, 10)}.\n     Evidencia: ${l.evidence.replace(/-->/g, '')}\n     LearningRecord: ${l.id} -->\n`;
    await writeFile(rulePath, md, 'utf8');
  }
  const updated = await prisma.learningRecord.update({ where: { id }, data: { status: accept ? 'ACCEPTED' : 'REJECTED', decidedAt: new Date(), rulePath } });
  emitChange('learnings');
  return toDTO(updated);
}
