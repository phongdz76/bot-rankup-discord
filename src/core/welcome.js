import { EmbedBuilder, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { config } from '../config/index.js';
import { getGuildConfig, SettingsError, textChannelTypes } from '../services/guildConfig.js';
import { isSafeGameRole } from '../services/gameRoles.js';
import { ensureUser } from '../services/xp.js';
import { syncUserRoles } from './level.js';

const hexColorPattern = /^#[0-9a-f]{6}$/i;

export function renderMemberMessage(template, member) {
  const variables = {
    user: `<@${member.id}>`, username: escapeMarkdown(member.displayName || member.user.username),
    server: escapeMarkdown(member.guild.name), memberCount: String(member.guild.memberCount),
  };
  return template.replace(/\{(user|username|server|memberCount)\}/g, (_, key) => variables[key]).slice(0, 2000);
}

export function buildMemberMessagePayload(message, member, type) {
  const content = renderMemberMessage(message.message, member);
  const allowedMentions = { parse: [], users: type === 'welcome' ? [member.id] : [] };
  if (!message.useEmbed) return { content, allowedMentions };
  const embed = new EmbedBuilder()
    .setColor(hexColorPattern.test(message.color || '') ? message.color : config.theme.color)
    .setDescription(content)
    .setThumbnail(member.user.displayAvatarURL())
    .setFooter({ text: config.theme.footerText })
    .setTimestamp();
  if (message.title) embed.setTitle(renderMemberMessage(message.title, member).slice(0, 256));
  if (message.imageUrl) embed.setImage(message.imageUrl);
  return { embeds: [embed], allowedMentions };
}

export async function assignJoinRoles(member, settings) {
  const joinRoles = settings?.joinRoles || [];
  if (!joinRoles.length || !member?.roles?.add) return [];
  const added = [];
  for (const roleId of joinRoles) {
    if (member.roles.cache?.has(roleId)) continue;
    const role = member.guild.roles.cache.get(roleId) || await member.guild.roles.fetch(roleId).catch(() => null);
    if (!role || role.id === member.guild.id || !isSafeGameRole(role)) continue;
    await member.roles.add(roleId, 'Hutao-Chan Join Role').catch(() => null);
    added.push(roleId);
  }
  return added;
}

export async function handleMemberEvent(member, type) {
  if (member.user.bot) return;
  const settings = await getGuildConfig(member.guild.id);
  if (type === 'welcome') {
    const user = await ensureUser(member, settings);
    await syncUserRoles(member, user.level, settings);
    await assignJoinRoles(member, settings);
  }
  const message = settings[type];
  if (!message.enabled || !message.channelId) return;
  const channel = await member.guild.channels.fetch(message.channelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.send) return;
  const payload = buildMemberMessagePayload(message, member, type);
  await channel.send(payload);
}

export async function sendTestWelcomeMessage(guild, type, userId) {
  if (!['welcome', 'goodbye'].includes(type)) throw new SettingsError('Loại tin nhắn thử nghiệm không hợp lệ.');
  const settings = await getGuildConfig(guild.id);
  const message = settings[type];
  if (!message?.channelId) throw new SettingsError('Hãy chọn kênh và lưu cấu hình trước khi gửi thử.');
  await guild.channels.fetch();
  const me = await guild.members.fetchMe();
  const channel = guild.channels.cache.get(message.channelId);
  if (!channel || !textChannelTypes.includes(channel.type)) throw new SettingsError('Kênh đã chọn không khả dụng.');
  const req = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
  if (message.useEmbed) req.push(PermissionFlagsBits.EmbedLinks);
  if (!channel.permissionsFor(me)?.has(req)) throw new SettingsError(`Bot thiếu quyền xem/gửi tin trong #${channel.name}.`);
  const member = await guild.members.fetch(userId).catch(() => null) || me;
  const payload = buildMemberMessagePayload(message, member, type);
  const sent = await channel.send(payload);
  return { url: sent.url || `https://discord.com/channels/${guild.id}/${channel.id}/${sent.id}` };
}
