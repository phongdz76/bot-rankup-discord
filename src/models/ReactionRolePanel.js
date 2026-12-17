import mongoose from 'mongoose';

const reactionRoleItemSchema = new mongoose.Schema({
  emoji: { type: String, required: true, maxlength: 100 },
  emojiKey: { type: String, required: true, maxlength: 100 },
  roleId: { type: String, required: true },
  label: { type: String, default: '', maxlength: 80 },
}, { _id: false });

const reactionRolePanelSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 100 },
  channelId: { type: String, default: null },
  messageId: { type: String, default: null },
  title: { type: String, default: 'Chọn vai trò', maxlength: 256 },
  description: { type: String, default: '', maxlength: 4000 },
  fieldTitle: { type: String, default: 'React để nhận vai trò, bỏ react để gỡ vai trò', maxlength: 256 },
  color: { type: String, default: '#0099ff', maxlength: 7 },
  mode: { type: String, enum: ['multiple', 'single'], default: 'multiple' },
  showCounts: { type: Boolean, default: true },
  items: { type: [reactionRoleItemSchema], default: [] },
}, { timestamps: true });

reactionRolePanelSchema.index({ guildId: 1, messageId: 1 });

export const ReactionRolePanel = mongoose.model('ReactionRolePanel', reactionRolePanelSchema);
