import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { config } from '../config/index.js';
import { ReactionRolePanel } from '../models/ReactionRolePanel.js';
import { SettingsError, textChannelTypes } from './guildConfig.js';
import { isSafeGameRole } from './gameRoles.js';

const idPattern = /^\d{17,20}$/;
const hexColorPattern = /^#[0-9a-f]{6}$/i;
const customEmojiRegex = /^<(a?):([a-zA-Z0-9_]{1,32}):(\d{17,20})>$/;
const pendingRefreshes = new Map();

const assert = (cond, msg, status = 400) => { if (!cond) throw new SettingsError(msg, status); };

export function parseEmojiInput(raw, guildEmojis = null) {
  const text = String(raw || '').trim();
  assert(text.length > 0 && text.length <= 100, 'Emoji không được để trống.');
  const customMatch = text.match(customEmojiRegex);
  if (customMatch) {
    const [, animated, name, id] = customMatch;
    return {
      emoji: `<${animated}:${name}:${id}>`,
      emojiKey: id,
      reactIdentifier: id,
    };
  }
  if (idPattern.test(text)) {
    const found = guildEmojis?.get?.(text);
    const animated = found?.animated ? 'a' : '';
    const name = found?.name || 'e';
    return {
      emoji: `<${animated}:${name}:${text}>`,
      emojiKey: text,
      reactIdentifier: text,
    };
  }
  // Unicode emoji
  assert(!/\s/.test(text) && text.length <= 24, 'Emoji Unicode không hợp lệ.');
  return {
    emoji: text,
    emojiKey: text,
    reactIdentifier: text,
  };
}

export async function computeRoleMemberCounts(guild, roleIds) {
  const counts = new Map(roleIds.map(id => [id, 0]));
  if (!guild?.members || !roleIds.length) return counts;
  const cache = guild.members.cache;
  if (typeof guild.members.fetch === 'function' && (!cache || cache.size < (guild.memberCount || 0))) {
    await guild.members.fetch().catch(() => null);
  }
  const members = guild.members.cache?.values?.();
  if (!members) return counts;
  for (const member of members) {
    if (member.user?.bot) continue;
    for (const roleId of roleIds) {
      if (member.roles?.cache?.has(roleId)) {
        counts.set(roleId, (counts.get(roleId) || 0) + 1);
      }
    }
  }
  return counts;
}

export function buildReactionRoleEmbed(panel, roleCounts = null) {
  const showCounts = panel.showCounts !== false && roleCounts instanceof Map;
  const lines = (panel.items || []).map(item => {
    const suffix = item.label ? ` (${item.label})` : '';
    const countPart = showCounts ? ` · **${(roleCounts.get(item.roleId) || 0).toLocaleString('vi-VN')}** thành viên` : '';
    return `> ${item.emoji} \`-\` <@&${item.roleId}>${suffix}${countPart}`;
  });
  const embed = new EmbedBuilder()
    .setColor(hexColorPattern.test(panel.color || '') ? panel.color : '#0099ff')
    .setTitle(panel.title || panel.name || 'Chọn vai trò');
  if (panel.description) embed.setDescription(panel.description);
  if (lines.length) {
    embed.addFields({
      name: panel.fieldTitle || 'React để nhận vai trò, bỏ react để gỡ vai trò',
      value: lines.join('\n').slice(0, 1024),
      inline: false,
    });
  }
  if (showCounts) {
    embed.setFooter({ text: `Số lượng thành viên tự động cập nhật • ${config.theme.footerText}` });
  }
  return embed;
}

export async function listReactionRolePanels(guildId) {
  return ReactionRolePanel.find({ guildId }).sort({ createdAt: 1 }).lean();
}

export function validateReactionRoleInput(input, guildEmojis = null) {
  assert(input && typeof input === 'object', 'Dữ liệu bảng Reaction Roles không hợp lệ.');
  const name = String(input.name || '').trim();
  assert(name.length >= 1 && name.length <= 100, 'Tên bảng phải từ 1–100 ký tự.');
  const title = String(input.title || name).trim();
  assert(title.length <= 256, 'Tiêu đề tối đa 256 ký tự.');
  const description = String(input.description || '').trim();
  assert(description.length <= 4000, 'Mô tả tối đa 4000 ký tự.');
  const fieldTitle = String(input.fieldTitle || 'React để nhận vai trò, bỏ react để gỡ vai trò').trim();
  assert(fieldTitle.length <= 256, 'Tiêu đề mục danh sách tối đa 256 ký tự.');
  const color = input.color ? String(input.color).trim().toLowerCase() : '#0099ff';
  assert(hexColorPattern.test(color), 'Mã màu phải theo định dạng #RRGGBB.');
  const mode = input.mode || 'multiple';
  assert(['multiple', 'single'].includes(mode), 'Chế độ chọn không hợp lệ.');
  const showCounts = input.showCounts !== false;
  const channelId = input.channelId ? String(input.channelId).trim() : null;
  assert(channelId === null || idPattern.test(channelId), 'Kênh đăng bảng không hợp lệ.');
  const messageId = input.messageId ? String(input.messageId).trim() : null;
  assert(messageId === null || idPattern.test(messageId), 'ID tin nhắn không hợp lệ.');
  assert(Array.isArray(input.items) && input.items.length >= 1 && input.items.length <= 20, 'Cần từ 1 đến 20 mục emoji – vai trò (giới hạn reaction của Discord).');

  const usedEmojis = new Set();
  const usedRoles = new Set();
  const items = input.items.map(raw => {
    assert(raw && typeof raw === 'object', 'Mục reaction role không hợp lệ.');
    const parsed = parseEmojiInput(raw.emoji, guildEmojis);
    assert(!usedEmojis.has(parsed.emojiKey), 'Mỗi emoji chỉ được dùng một lần trong cùng bảng.');
    const roleId = String(raw.roleId || '').trim();
    assert(idPattern.test(roleId), 'Role ID không hợp lệ.');
    assert(!usedRoles.has(roleId), 'Mỗi vai trò chỉ được dùng một lần trong cùng bảng.');
    usedEmojis.add(parsed.emojiKey);
    usedRoles.add(roleId);
    return {
      emoji: parsed.emoji,
      emojiKey: parsed.emojiKey,
      roleId,
      label: String(raw.label || '').trim().slice(0, 80),
    };
  });

  return { name, title, description, fieldTitle, color, mode, showCounts, channelId, messageId, items };
}

export async function saveReactionRolePanel(guild, input, panelId = null) {
  await Promise.all([guild.roles.fetch(), guild.channels.fetch(), guild.emojis?.fetch?.().catch(() => null)]);
  const me = await guild.members.fetchMe();
  const validated = validateReactionRoleInput(input, guild.emojis?.cache);

  if (validated.channelId) {
    const ch = guild.channels.cache.get(validated.channelId);
    assert(ch && textChannelTypes.includes(ch.type), 'Kênh đăng bảng không thuộc máy chủ này.');
  }
  assert(me.permissions.has(PermissionFlagsBits.ManageRoles), 'Bot cần quyền Quản lý vai trò để dùng Reaction Roles.');
  for (const item of validated.items) {
    const role = guild.roles.cache.get(item.roleId);
    assert(role && role.id !== guild.id && isSafeGameRole(role), 'Vai trò trong Reaction Roles phải nằm dưới bot và không có quyền quản trị/điều hành.');
  }

  if (panelId) {
    const updated = await ReactionRolePanel.findOneAndUpdate(
      { _id: panelId, guildId: guild.id },
      { $set: validated },
      { new: true, runValidators: true },
    ).lean();
    assert(updated, 'Không tìm thấy bảng Reaction Roles cần cập nhật.', 404);
    return updated;
  }

  const count = await ReactionRolePanel.countDocuments({ guildId: guild.id });
  assert(count < 25, 'Mỗi máy chủ tối đa 25 bảng Reaction Roles.');
  const created = await ReactionRolePanel.create({ guildId: guild.id, ...validated });
  return created.toObject();
}

export async function deleteReactionRolePanel(guildId, panelId) {
  const deleted = await ReactionRolePanel.findOneAndDelete({ _id: panelId, guildId }).lean();
  assert(deleted, 'Không tìm thấy bảng Reaction Roles.', 404);
  return deleted;
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function publishReactionRolePanel(guild, panelId, channelId, { editExisting = true } = {}) {
  const panel = await ReactionRolePanel.findOne({ _id: panelId, guildId: guild.id });
  assert(panel, 'Không tìm thấy bảng Reaction Roles.', 404);
  const targetChannelId = channelId || panel.channelId;
  assert(targetChannelId && idPattern.test(targetChannelId), 'Hãy chọn kênh để đăng bảng Reaction Roles.');

  await Promise.all([guild.channels.fetch(), guild.roles.fetch(), guild.emojis?.fetch?.().catch(() => null)]);
  const me = await guild.members.fetchMe();
  const channel = guild.channels.cache.get(targetChannelId);
  assert(channel && textChannelTypes.includes(channel.type), 'Hãy chọn kênh văn bản thuộc máy chủ này.');
  const perms = channel.permissionsFor(me);
  assert(
    perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AddReactions, PermissionFlagsBits.ReadMessageHistory]),
    `Bot thiếu quyền Xem kênh, Gửi tin nhắn, Nhúng liên kết, Thêm biểu cảm (Add Reactions) hoặc Đọc lịch sử tin nhắn trong #${channel.name}.`,
  );

  const roleCounts = panel.showCounts !== false
    ? await computeRoleMemberCounts(guild, panel.items.map(i => i.roleId))
    : null;
  const payload = { embeds: [buildReactionRoleEmbed(panel, roleCounts)], allowedMentions: { parse: [] } };
  let sentMessage = null;
  if (editExisting && panel.messageId && panel.channelId === targetChannelId && channel.messages?.fetch) {
    const existing = await channel.messages.fetch(panel.messageId).catch(() => null);
    if (existing && existing.author?.id === guild.client.user?.id) {
      sentMessage = await existing.edit(payload);
    }
  }
  if (!sentMessage) {
    sentMessage = await channel.send(payload);
  }

  for (const item of panel.items) {
    await sentMessage.react(item.emojiKey).catch(() => null);
    if (panel.items.length > 1) await delay(300);
  }

  panel.channelId = targetChannelId;
  panel.messageId = sentMessage.id;
  await panel.save();

  return {
    panel: panel.toObject(),
    url: sentMessage.url || `https://discord.com/channels/${guild.id}/${targetChannelId}/${sentMessage.id}`,
  };
}

export async function handleReactionRoleChange(reaction, user, added) {
  if (!reaction || !user || user.bot) return false;
  if (reaction.partial) {
    try { await reaction.fetch(); } catch { return false; }
  }
  const message = reaction.message;
  if (!message) return false;
  if (message.partial) {
    try { await message.fetch(); } catch { return false; }
  }
  const guild = message.guild;
  if (!guild) return false;

  const panel = await ReactionRolePanel.findOne({ guildId: guild.id, messageId: message.id }).lean();
  if (!panel) return false;

  const emojiKey = reaction.emoji.id || reaction.emoji.name;
  const item = panel.items.find(entry => entry.emojiKey === emojiKey);
  if (!item) return false;

  const role = guild.roles.cache.get(item.roleId) || await guild.roles.fetch(item.roleId).catch(() => null);
  if (!role || !isSafeGameRole(role)) return false;

  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return false;

  if (added) {
    if (!member.roles.cache.has(role.id)) {
      await member.roles.add(role.id, `Hutao-Chan Reaction Role (${panel.name})`).catch(() => null);
    }
    if (panel.mode === 'single') {
      const otherIds = panel.items
        .map(entry => entry.roleId)
        .filter(id => id !== role.id && member.roles.cache.has(id));
      for (const otherId of otherIds) {
        await member.roles.remove(otherId, `Hutao-Chan Reaction Role single-mode (${panel.name})`).catch(() => null);
      }
    }
  } else if (member.roles.cache.has(role.id)) {
    await member.roles.remove(role.id, `Hutao-Chan Reaction Role removed (${panel.name})`).catch(() => null);
  }
  if (panel.showCounts !== false) {
    await refreshReactionRolePanelMessage(guild, panel).catch(() => null);
  }
  return true;
}

export async function refreshReactionRolePanelMessage(guild, panel) {
  if (!guild || !panel?.channelId || !panel?.messageId || panel.showCounts === false) return false;
  const channel = guild.channels.cache.get(panel.channelId) || await guild.channels.fetch(panel.channelId).catch(() => null);
  if (!channel?.messages?.fetch) return false;
  const existing = await channel.messages.fetch(panel.messageId).catch(() => null);
  if (!existing || existing.author?.id !== guild.client.user?.id) return false;
  const roleCounts = await computeRoleMemberCounts(guild, (panel.items || []).map(i => i.roleId));
  await existing.edit({ embeds: [buildReactionRoleEmbed(panel, roleCounts)], allowedMentions: { parse: [] } });
  return true;
}

export function scheduleReactionRoleCountRefresh(guild, changedRoleIds = []) {
  if (!guild?.id || !changedRoleIds.length) return;
  const key = guild.id;
  if (pendingRefreshes.has(key)) clearTimeout(pendingRefreshes.get(key));
  const timer = setTimeout(async () => {
    pendingRefreshes.delete(key);
    try {
      const panels = await ReactionRolePanel.find({
        guildId: guild.id,
        showCounts: { $ne: false },
        messageId: { $ne: null },
        'items.roleId': { $in: changedRoleIds },
      }).lean();
      for (const panel of panels) {
        await refreshReactionRolePanelMessage(guild, panel).catch(() => null);
      }
    } catch { /* bỏ qua lỗi mạng tạm thời */ }
  }, 2500);
  timer.unref?.();
  pendingRefreshes.set(key, timer);
}
