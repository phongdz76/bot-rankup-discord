import { ModCase } from '../models/ModCase.js';
import { logModAction } from './logging.js';

export async function createModCase({ guild, guildId, action, targetId, targetTag = '', moderatorId, moderatorTag = '', reason = 'Không ghi lý do', durationMinutes = null }) {
  const gid = guild?.id || guildId;
  const last = await ModCase.findOne({ guildId: gid }).sort({ caseNumber: -1 }).select('caseNumber').lean();
  const caseNumber = (last?.caseNumber || 0) + 1;
  const doc = await ModCase.create({
    guildId: gid,
    caseNumber,
    action,
    targetId,
    targetTag: String(targetTag || '').slice(0, 100),
    moderatorId,
    moderatorTag: String(moderatorTag || '').slice(0, 100),
    reason: String(reason || 'Không ghi lý do').slice(0, 500),
    durationMinutes,
    active: true,
  });
  const plain = doc.toObject();
  if (guild) await logModAction(guild, plain);
  return plain;
}

export async function listModCases(guildId, { targetId = null, limit = 30 } = {}) {
  const query = { guildId };
  if (targetId) query.targetId = targetId;
  return ModCase.find(query).sort({ caseNumber: -1 }).limit(Math.min(Math.max(Number(limit) || 30, 1), 100)).lean();
}

export async function getUserWarnings(guildId, targetId) {
  return ModCase.find({ guildId, targetId, action: { $in: ['warn', 'automod'] }, active: true })
    .sort({ caseNumber: -1 })
    .limit(25)
    .lean();
}

export async function clearUserWarnings(guildId, targetId) {
  const result = await ModCase.updateMany(
    { guildId, targetId, action: { $in: ['warn', 'automod'] }, active: true },
    { $set: { active: false } },
  );
  return result.modifiedCount || 0;
}
