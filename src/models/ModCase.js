import mongoose from 'mongoose';

const modCaseSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  caseNumber: { type: Number, required: true },
  action: {
    type: String,
    enum: ['warn', 'timeout', 'kick', 'ban', 'automod', 'purge', 'lock', 'unlock'],
    required: true,
  },
  targetId: { type: String, required: true },
  targetTag: { type: String, default: '', maxlength: 100 },
  moderatorId: { type: String, required: true },
  moderatorTag: { type: String, default: '', maxlength: 100 },
  reason: { type: String, default: 'Không ghi lý do', maxlength: 500 },
  durationMinutes: { type: Number, default: null },
  active: { type: Boolean, default: true },
}, { timestamps: true });

modCaseSchema.index({ guildId: 1, caseNumber: -1 });
modCaseSchema.index({ guildId: 1, targetId: 1, action: 1 });

export const ModCase = mongoose.model('ModCase', modCaseSchema);
