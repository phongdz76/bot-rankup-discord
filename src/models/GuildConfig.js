import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  channelId: { type: String, default: null },
  message: { type: String, required: true, maxlength: 1800 },
  useEmbed: { type: Boolean, default: true },
  title: { type: String, default: '', maxlength: 256 },
  color: { type: String, default: '', maxlength: 7 },
  imageUrl: { type: String, default: '', maxlength: 500 },
}, { _id: false });

const autoModSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  blockInvites: { type: Boolean, default: false },
  blockLinks: { type: Boolean, default: false },
  allowedDomains: { type: [String], default: [] },
  badWords: { type: [String], default: [] },
  spamEnabled: { type: Boolean, default: false },
  spamMaxMessages: { type: Number, default: 5, min: 3, max: 30 },
  spamWindowSeconds: { type: Number, default: 5, min: 2, max: 60 },
  maxMentions: { type: Number, default: 0, min: 0, max: 50 },
  action: { type: String, enum: ['delete', 'warn', 'timeout'], default: 'delete' },
  timeoutMinutes: { type: Number, default: 5, min: 1, max: 1440 },
  ignoredChannels: { type: [String], default: [] },
  ignoredRoles: { type: [String], default: [] },
}, { _id: false });

const loggingSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  channelId: { type: String, default: null },
  events: {
    messageDelete: { type: Boolean, default: true },
    messageEdit: { type: Boolean, default: true },
    memberJoin: { type: Boolean, default: true },
    memberLeave: { type: Boolean, default: true },
    memberRoleUpdate: { type: Boolean, default: true },
    voiceActivity: { type: Boolean, default: true },
    moderation: { type: Boolean, default: true },
  },
  ignoredChannels: { type: [String], default: [] },
}, { _id: false });

const guildConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  levelMode: { type: String, enum: ['role_mapping', 'unlimited'], default: 'unlimited' },
  levelUpChannelId: { type: String, default: null },
  roleRewards: [{
    _id: false,
    level: { type: Number, required: true, min: 0, max: 100000 },
    roleId: { type: String, required: true },
    roleName: { type: String, maxlength: 100 },
  }],
  // Vai trò có sẵn chỉ dùng để đối chiếu cấp, không tự động trao/gỡ.
  roleBaselines: [{
    _id: false,
    level: { type: Number, required: true, min: 0, max: 100000 },
    roleId: { type: String, required: true },
  }],
  welcome: { type: messageSchema, required: true },
  goodbye: { type: messageSchema, required: true },
  joinRoles: { type: [String], default: [] },
  autoMod: { type: autoModSchema, default: () => ({}) },
  logging: { type: loggingSchema, default: () => ({}) },
  xpSettings: {
    chat: {
      min: { type: Number, min: 0, max: 10000 },
      max: { type: Number, min: 0, max: 10000 },
      cooldownSeconds: { type: Number, min: 1, max: 86400 },
    },
    voice: {
      rewardPerMinute: { type: Number, min: 0, max: 10000 },
      minChannelMembers: { type: Number, min: 2, max: 100 },
    },
  },
  excludedChannels: [String], excludedRoles: [String],
  gameRoles: {
    enabled: { type: Boolean, default: false }, mode: { type: String, enum: ['multiple', 'single'], default: 'multiple' },
    roles: [{ _id: false, roleId: { type: String, required: true }, label: { type: String, required: true, maxlength: 80 } }],
  },
  revision: { type: Number, default: 0 },
}, { timestamps: true });

export const GuildConfig = mongoose.model('GuildConfig', guildConfigSchema);
