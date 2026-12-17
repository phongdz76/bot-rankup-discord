import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { getDefaultGuildConfig } from '../config/index.js';
import { GuildConfig } from '../models/GuildConfig.js';
import { gameRoleDefaults, isSafeGameRole, validateGameRoleResources } from './gameRoles.js';

export class SettingsError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const textChannelTypes = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const idPattern = /^\d{17,20}$/;
const hexColorPattern = /^#[0-9a-f]{6}$/i;
const assert = (condition, message) => { if (!condition) throw new SettingsError(message); };
const integer = (value, min, max, label) => assert(
  Number.isInteger(value) && value >= min && value <= max, `${label}: nhập số nguyên từ ${min} đến ${max}.`,
);
const optionalId = value => value === null || value === '' || value === undefined || (typeof value === 'string' && idPattern.test(value));
const normalizeId = value => (typeof value === 'string' && idPattern.test(value) ? value : null);
const validateOptionalColor = (value, label) => {
  if (!value) return '';
  assert(typeof value === 'string' && hexColorPattern.test(value.trim()), `${label}: mã màu phải theo dạng #RRGGBB.`);
  return value.trim().toLowerCase();
};
const validateOptionalImageUrl = (value, label) => {
  if (!value) return '';
  assert(typeof value === 'string' && value.trim().length <= 500, `${label}: đường dẫn ảnh tối đa 500 ký tự.`);
  const trimmed = value.trim();
  let parsed;
  try { parsed = new URL(trimmed); } catch { throw new SettingsError(`${label}: đường dẫn ảnh không hợp lệ.`); }
  assert(parsed.protocol === 'https:', `${label}: chỉ chấp nhận đường dẫn ảnh HTTPS.`);
  return trimmed;
};

// Không cache: thay đổi từ web và /setup có hiệu lực ở lần xử lý tiếp theo.
export async function getGuildConfig(guildId) {
  const defaults = getDefaultGuildConfig(guildId);
  const stored = await GuildConfig.findOne({ guildId }).lean();
  if (!stored) return defaults;
  return {
    ...defaults,
    ...stored,
    welcome: { ...defaults.welcome, ...(stored.welcome || {}) },
    goodbye: { ...defaults.goodbye, ...(stored.goodbye || {}) },
    joinRoles: Array.isArray(stored.joinRoles) ? stored.joinRoles : [],
    autoMod: { ...defaults.autoMod, ...(stored.autoMod || {}) },
    logging: {
      ...defaults.logging,
      ...(stored.logging || {}),
      events: { ...defaults.logging.events, ...(stored.logging?.events || {}) },
    },
    gameRoles: { ...defaults.gameRoles, ...(stored.gameRoles || {}) },
  };
}

export function validateSettings(input, guildId) {
  assert(input && typeof input === 'object' && !Array.isArray(input), 'Cấu hình không hợp lệ.');
  assert(['role_mapping', 'unlimited'].includes(input.levelMode), 'Chế độ level không hợp lệ.');
  assert(optionalId(input.levelUpChannelId), 'Kênh thông báo không hợp lệ.');
  const levelUpChannelId = normalizeId(input.levelUpChannelId);
  const messages = {};
  for (const key of ['welcome', 'goodbye']) {
    const value = input[key];
    assert(value && typeof value.enabled === 'boolean' && typeof value.useEmbed === 'boolean', `${key}: trạng thái không hợp lệ.`);
    assert(optionalId(value.channelId), `${key}: kênh không hợp lệ.`);
    const channelId = normalizeId(value.channelId);
    assert(!value.enabled || channelId, `${key}: hãy chọn kênh trước khi bật.`);
    assert(typeof value.message === 'string' && value.message.trim().length > 0 && value.message.length <= 1800, `${key}: nội dung phải có 1–1800 ký tự.`);
    const title = typeof value.title === 'string' ? value.title.trim() : '';
    assert(title.length <= 256, `${key}: tiêu đề tối đa 256 ký tự.`);
    const color = validateOptionalColor(value.color, `${key}: màu khung`);
    const imageUrl = validateOptionalImageUrl(value.imageUrl, `${key}: ảnh banner`);
    messages[key] = { enabled: value.enabled, useEmbed: value.useEmbed, channelId, message: value.message.trim(), title, color, imageUrl };
  }
  const chat = input.xpSettings?.chat;
  const voice = input.xpSettings?.voice;
  assert(chat && voice, 'Thiếu cấu hình XP.');
  integer(chat.min, 0, 10000, 'XP chat tối thiểu');
  integer(chat.max, chat.min, 10000, 'XP chat tối đa');
  integer(chat.cooldownSeconds, 1, 86400, 'Cooldown');
  integer(voice.rewardPerMinute, 0, 10000, 'XP voice');
  integer(voice.minChannelMembers, 2, 100, 'Số người trong voice');
  assert(Array.isArray(input.roleRewards) && input.roleRewards.length <= 250, 'Tối đa 250 mốc role.');
  const levels = new Set();
  const roles = new Set();
  const roleRewards = input.roleRewards.map(reward => {
    assert(reward && typeof reward === 'object', 'Mốc role không hợp lệ.');
    integer(reward.level, 0, 100000, 'Mốc level');
    assert(typeof reward.roleId === 'string' && idPattern.test(reward.roleId), 'Role ID không hợp lệ.');
    assert(!levels.has(reward.level) && !roles.has(reward.roleId), 'Mỗi mốc level và mỗi role chỉ được xuất hiện một lần.');
    levels.add(reward.level); roles.add(reward.roleId);
    return { level: reward.level, roleId: reward.roleId, roleName: String(reward.roleName || '').slice(0, 100) };
  }).sort((a, b) => a.level - b.level);
  assert(input.levelMode !== 'role_mapping' || roleRewards.length > 0, 'Role Mapping cần ít nhất một mốc role.');
  const excluded = {};
  for (const key of ['excludedChannels', 'excludedRoles']) {
    assert(Array.isArray(input[key]) && input[key].length <= 500 && input[key].every(id => typeof id === 'string' && idPattern.test(id)), `${key}: danh sách ID không hợp lệ.`);
    excluded[key] = [...new Set(input[key])];
  }
  const rawJoinRoles = input.joinRoles ?? [];
  assert(Array.isArray(rawJoinRoles) && rawJoinRoles.length <= 20 && rawJoinRoles.every(id => typeof id === 'string' && idPattern.test(id)), 'Join Roles: tối đa 20 vai trò hợp lệ.');
  const joinRoles = [...new Set(rawJoinRoles)];

  const games = input.gameRoles || gameRoleDefaults();
  assert(typeof games.enabled === 'boolean' && ['single', 'multiple'].includes(games.mode), 'Cấu hình role game không hợp lệ.');
  assert(Array.isArray(games.roles) && games.roles.length <= 25, 'Tối đa 25 role game trong một bảng chọn.');
  const gameIds = new Set();
  const gameRoles = { enabled: games.enabled, mode: games.mode, roles: games.roles.map(item => {
    assert(item && typeof item.roleId === 'string' && idPattern.test(item.roleId), 'Role game không hợp lệ.');
    assert(!gameIds.has(item.roleId), 'Mỗi role game chỉ được xuất hiện một lần.');
    assert(typeof item.label === 'string' && item.label.trim().length > 0 && item.label.trim().length <= 80, 'Tên game phải có 1–80 ký tự.');
    assert(!roles.has(item.roleId) && !(input.roleBaselines || []).some(role => role.roleId === item.roleId), 'Role game không được trùng role cấp bậc.');
    gameIds.add(item.roleId);
    return { roleId: item.roleId, label: item.label.trim() };
  }) };
  assert(!gameRoles.enabled || gameRoles.roles.length > 0, 'Thêm ít nhất một role game trước khi bật.');

  const defaultAutoMod = getDefaultGuildConfig(guildId).autoMod;
  const rawAutoMod = input.autoMod ? { ...defaultAutoMod, ...input.autoMod } : defaultAutoMod;
  assert(typeof rawAutoMod.enabled === 'boolean' && typeof rawAutoMod.blockInvites === 'boolean' &&
    typeof rawAutoMod.blockLinks === 'boolean' && typeof rawAutoMod.spamEnabled === 'boolean', 'Cấu hình AutoMod không hợp lệ.');
  assert(['delete', 'warn', 'timeout'].includes(rawAutoMod.action), 'Hành động AutoMod không hợp lệ.');
  integer(rawAutoMod.spamMaxMessages, 3, 30, 'Số tin nhắn spam');
  integer(rawAutoMod.spamWindowSeconds, 2, 60, 'Khoảng thời gian chống spam');
  integer(rawAutoMod.maxMentions, 0, 50, 'Giới hạn gắn thẻ');
  integer(rawAutoMod.timeoutMinutes, 1, 1440, 'Thời gian khóa mõm AutoMod');
  const parseList = (list, maxItems, maxLen, label) => {
    const arr = Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[\n,]+/) : null;
    assert(arr !== null, `${label}: danh sách không hợp lệ.`);
    const cleaned = [...new Set(arr.map(s => String(s).trim().toLowerCase()).filter(Boolean))];
    assert(cleaned.length <= maxItems, `${label}: tối đa ${maxItems} mục.`);
    assert(cleaned.every(s => s.length <= maxLen), `${label}: mỗi mục tối đa ${maxLen} ký tự.`);
    return cleaned;
  };
  const allowedDomains = parseList(rawAutoMod.allowedDomains, 50, 100, 'Tên miền cho phép');
  const badWords = parseList(rawAutoMod.badWords, 200, 60, 'Từ cấm');
  const amIgnoredChannels = rawAutoMod.ignoredChannels ?? [];
  const amIgnoredRoles = rawAutoMod.ignoredRoles ?? [];
  assert(Array.isArray(amIgnoredChannels) && amIgnoredChannels.length <= 500 && amIgnoredChannels.every(id => typeof id === 'string' && idPattern.test(id)), 'AutoMod: kênh miễn trừ không hợp lệ.');
  assert(Array.isArray(amIgnoredRoles) && amIgnoredRoles.length <= 500 && amIgnoredRoles.every(id => typeof id === 'string' && idPattern.test(id)), 'AutoMod: vai trò miễn trừ không hợp lệ.');
  const autoMod = {
    enabled: rawAutoMod.enabled,
    blockInvites: rawAutoMod.blockInvites,
    blockLinks: rawAutoMod.blockLinks,
    allowedDomains,
    badWords,
    spamEnabled: rawAutoMod.spamEnabled,
    spamMaxMessages: rawAutoMod.spamMaxMessages,
    spamWindowSeconds: rawAutoMod.spamWindowSeconds,
    maxMentions: rawAutoMod.maxMentions,
    action: rawAutoMod.action,
    timeoutMinutes: rawAutoMod.timeoutMinutes,
    ignoredChannels: [...new Set(amIgnoredChannels)],
    ignoredRoles: [...new Set(amIgnoredRoles)],
  };

  const defaultLogging = getDefaultGuildConfig(guildId).logging;
  const rawLogging = input.logging ? { ...defaultLogging, ...input.logging, events: { ...defaultLogging.events, ...(input.logging.events || {}) } } : defaultLogging;
  assert(typeof rawLogging.enabled === 'boolean', 'Cấu hình Nhật ký không hợp lệ.');
  assert(optionalId(rawLogging.channelId), 'Kênh nhật ký không hợp lệ.');
  const logChannelId = normalizeId(rawLogging.channelId);
  assert(!rawLogging.enabled || logChannelId, 'Hãy chọn kênh nhật ký trước khi bật.');
  const eventKeys = ['messageDelete', 'messageEdit', 'memberJoin', 'memberLeave', 'memberRoleUpdate', 'voiceActivity', 'moderation'];
  const events = {};
  for (const key of eventKeys) {
    assert(typeof rawLogging.events[key] === 'boolean', `Nhật ký (${key}): trạng thái không hợp lệ.`);
    events[key] = rawLogging.events[key];
  }
  const logIgnoredChannels = rawLogging.ignoredChannels ?? [];
  assert(Array.isArray(logIgnoredChannels) && logIgnoredChannels.length <= 500 && logIgnoredChannels.every(id => typeof id === 'string' && idPattern.test(id)), 'Nhật ký: kênh bỏ qua không hợp lệ.');
  const logging = {
    enabled: rawLogging.enabled,
    channelId: logChannelId,
    events,
    ignoredChannels: [...new Set(logIgnoredChannels)],
  };

  return {
    guildId, levelMode: input.levelMode, levelUpChannelId,
    roleRewards, gameRoles, joinRoles, autoMod, logging, ...messages, ...excluded,
    xpSettings: {
      chat: { min: chat.min, max: chat.max, cooldownSeconds: chat.cooldownSeconds },
      voice: { rewardPerMinute: voice.rewardPerMinute, minChannelMembers: voice.minChannelMembers },
    },
  };
}

export async function validateGuildResources(guild, settings) {
  await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
  const me = await guild.members.fetchMe();
  const destinations = [
    { channelId: settings.levelUpChannelId, useEmbed: true },
    ...['welcome', 'goodbye'].filter(k => settings[k].enabled).map(k => settings[k]),
    ...(settings.logging?.enabled ? [{ channelId: settings.logging.channelId, useEmbed: true }] : []),
  ].filter(destination => destination.channelId);
  for (const { channelId: id, useEmbed } of destinations) {
    const channel = guild.channels.cache.get(id);
    assert(channel && textChannelTypes.includes(channel.type), 'Hãy chọn kênh văn bản thuộc server này.');
    const permissions = channel.permissionsFor(me);
    const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
    if (useEmbed) required.push(PermissionFlagsBits.EmbedLinks);
    assert(permissions?.has(required), `Bot thiếu quyền xem/gửi tin${useEmbed ? '/nhúng liên kết' : ''} trong #${channel.name}.`);
  }
  assert(settings.excludedChannels.every(id => guild.channels.cache.has(id)), 'Kênh loại trừ không thuộc server.');
  assert(settings.excludedRoles.every(id => guild.roles.cache.has(id)), 'Role loại trừ không thuộc server.');
  assert((settings.autoMod?.ignoredChannels || []).every(id => guild.channels.cache.has(id)), 'AutoMod: kênh miễn trừ không thuộc server.');
  assert((settings.autoMod?.ignoredRoles || []).every(id => guild.roles.cache.has(id)), 'AutoMod: vai trò miễn trừ không thuộc server.');
  assert((settings.logging?.ignoredChannels || []).every(id => guild.channels.cache.has(id)), 'Nhật ký: kênh bỏ qua không thuộc server.');
  for (const reward of settings.roleRewards) {
    const role = guild.roles.cache.get(reward.roleId);
    assert(role && role.id !== guild.id && !role.managed && role.editable, 'Role thưởng phải thuộc server, nằm dưới role bot và không phải role tích hợp/@everyone.');
    assert(me.permissions.has(PermissionFlagsBits.ManageRoles), 'Bot cần quyền Quản lý vai trò.');
    reward.roleName = role.name;
  }
  for (const roleId of settings.joinRoles || []) {
    const role = guild.roles.cache.get(roleId);
    assert(role && role.id !== guild.id && isSafeGameRole(role), 'Join Role phải thuộc server, nằm dưới bot và không có quyền quản trị/điều hành.');
    assert(me.permissions.has(PermissionFlagsBits.ManageRoles), 'Bot cần quyền Quản lý vai trò để tự cấp Join Role.');
  }
  await validateGameRoleResources(guild, settings, me);
}

export async function saveGuildConfig(guild, input, revision, { signal } = {}) {
  signal?.throwIfAborted();
  integer(revision, 0, Number.MAX_SAFE_INTEGER, 'Phiên bản cấu hình');
  const settings = validateSettings(input, guild.id);
  await validateGuildResources(guild, settings);
  signal?.throwIfAborted();
  try {
    await GuildConfig.updateOne({ guildId: guild.id }, { $setOnInsert: getDefaultGuildConfig(guild.id) }, { upsert: true });
  } catch (error) { if (error.code !== 11000) throw error; }
  signal?.throwIfAborted();
  const updated = await GuildConfig.findOneAndUpdate(
    { guildId: guild.id, revision }, { $set: settings, $inc: { revision: 1 } },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new SettingsError('Cấu hình vừa thay đổi ở nơi khác. Tải lại trang rồi thử lại.', 409);
  return updated;
}
