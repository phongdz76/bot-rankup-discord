import { EmbedBuilder, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { config } from '../config/index.js';
import { getGuildConfig } from './guildConfig.js';

const LOG_COLORS = {
  messageDelete: '#d94c4c',
  messageEdit: '#e39b3d',
  memberJoin: '#3ba55d',
  memberLeave: '#ed4245',
  memberRoleUpdate: '#5865f2',
  voiceActivity: '#00a8fc',
  moderation: '#b31e1e',
};

const clip = (text, max = 950) => {
  const str = String(text || '').trim();
  if (!str) return '*(không có nội dung văn bản)*';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
};

export async function sendServerLog(guild, eventKey, buildEmbed, { channelId: sourceChannelId } = {}) {
  if (!guild?.id) return false;
  const settings = await getGuildConfig(guild.id);
  const logging = settings.logging;
  if (!logging?.enabled || !logging.channelId || !logging.events?.[eventKey]) return false;
  if (sourceChannelId && (logging.ignoredChannels?.includes(sourceChannelId) || sourceChannelId === logging.channelId)) return false;
  const channel = guild.channels.cache.get(logging.channelId) || await guild.channels.fetch(logging.channelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.send) return false;
  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  const perms = me ? channel.permissionsFor(me) : null;
  if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) return false;

  const embed = new EmbedBuilder()
    .setColor(LOG_COLORS[eventKey] || config.theme.color)
    .setFooter({ text: config.theme.footerText })
    .setTimestamp();
  buildEmbed(embed);
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(err => {
    console.warn('[Logging]', eventKey, err.message);
  });
  return true;
}

export async function logMessageDelete(message) {
  if (!message?.guild || message.author?.bot) return;
  const content = message.content || (message.attachments?.size ? `[${message.attachments.size} tệp đính kèm]` : '');
  if (!content && !message.author) return;
  await sendServerLog(message.guild, 'messageDelete', embed => {
    embed.setTitle('◎ Tin nhắn đã bị xóa')
      .addFields(
        { name: 'Thành viên', value: message.author ? `<@${message.author.id}> (${escapeMarkdown(message.author.tag || message.author.username)})` : 'Không xác định', inline: true },
        { name: 'Kênh', value: `<#${message.channelId}>`, inline: true },
        { name: 'Nội dung', value: clip(content) },
      );
  }, { channelId: message.channelId });
}

export async function logMessageUpdate(oldMessage, newMessage) {
  if (!newMessage?.guild || newMessage.author?.bot) return;
  const before = oldMessage?.content ?? '';
  const after = newMessage.content ?? '';
  if (!before && !after) return;
  if (before === after) return;
  await sendServerLog(newMessage.guild, 'messageEdit', embed => {
    embed.setTitle('◎ Tin nhắn đã được chỉnh sửa')
      .addFields(
        { name: 'Thành viên', value: `<@${newMessage.author.id}> (${escapeMarkdown(newMessage.author.tag || newMessage.author.username)})`, inline: true },
        { name: 'Kênh', value: `<#${newMessage.channelId}>`, inline: true },
        { name: 'Trước khi sửa', value: clip(before, 480) },
        { name: 'Sau khi sửa', value: clip(after, 480) },
      );
    if (newMessage.url) embed.setDescription(`[Đi tới tin nhắn ↗](${newMessage.url})`);
  }, { channelId: newMessage.channelId });
}

export async function logMemberJoin(member) {
  if (!member?.guild || member.user?.bot) return;
  await sendServerLog(member.guild, 'memberJoin', embed => {
    embed.setTitle('◎ Thành viên mới tham gia')
      .setThumbnail(member.user.displayAvatarURL?.() || null)
      .addFields(
        { name: 'Thành viên', value: `<@${member.id}> (${escapeMarkdown(member.user.tag || member.user.username)})`, inline: true },
        { name: 'Tổng thành viên', value: `${member.guild.memberCount}`, inline: true },
      );
    if (member.user.createdTimestamp) {
      embed.addFields({ name: 'Ngày tạo tài khoản', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true });
    }
  });
}

export async function logMemberLeave(member) {
  if (!member?.guild || member.user?.bot) return;
  const roles = [...(member.roles?.cache?.values?.() || [])]
    .filter(r => r.id !== member.guild.id)
    .slice(0, 15)
    .map(r => `<@&${r.id}>`);
  await sendServerLog(member.guild, 'memberLeave', embed => {
    embed.setTitle('◎ Thành viên rời máy chủ')
      .setThumbnail(member.user?.displayAvatarURL?.() || null)
      .addFields(
        { name: 'Thành viên', value: `<@${member.id}> (${escapeMarkdown(member.user?.tag || member.user?.username || member.id)})`, inline: true },
        { name: 'Còn lại', value: `${member.guild.memberCount}`, inline: true },
        ...(roles.length ? [{ name: 'Vai trò trước khi rời', value: roles.join(', ') }] : []),
      );
  });
}

export async function logMemberRoleUpdate(oldMember, newMember) {
  if (!oldMember || !newMember?.guild || newMember.user?.bot) return;
  const oldIds = new Set(oldMember.roles?.cache?.keys?.() || []);
  const newIds = new Set(newMember.roles?.cache?.keys?.() || []);
  const added = [...newIds].filter(id => id !== newMember.guild.id && !oldIds.has(id));
  const removed = [...oldIds].filter(id => id !== newMember.guild.id && !newIds.has(id));
  if (!added.length && !removed.length) return;
  await sendServerLog(newMember.guild, 'memberRoleUpdate', embed => {
    embed.setTitle('◎ Cập nhật vai trò thành viên')
      .addFields(
        { name: 'Thành viên', value: `<@${newMember.id}>`, inline: true },
        ...(added.length ? [{ name: '+ Vai trò được cấp', value: added.map(id => `<@&${id}>`).join(', ') }] : []),
        ...(removed.length ? [{ name: '− Vai trò bị gỡ', value: removed.map(id => `<@&${id}>`).join(', ') }] : []),
      );
  });
}

export async function logVoiceStateUpdate(oldState, newState) {
  const member = newState?.member || oldState?.member;
  const guild = newState?.guild || oldState?.guild;
  if (!guild || !member || member.user?.bot) return;
  const oldId = oldState?.channelId || null;
  const newId = newState?.channelId || null;
  if (oldId === newId) return;
  let title = '◎ Hoạt động phòng thoại';
  let desc = '';
  if (!oldId && newId) {
    title = '◎ Tham gia phòng thoại';
    desc = `<@${member.id}> đã vào <#${newId}>`;
  } else if (oldId && !newId) {
    title = '◎ Rời phòng thoại';
    desc = `<@${member.id}> đã rời <#${oldId}>`;
  } else {
    title = '◎ Chuyển phòng thoại';
    desc = `<@${member.id}> chuyển từ <#${oldId}> sang <#${newId}>`;
  }
  await sendServerLog(guild, 'voiceActivity', embed => {
    embed.setTitle(title).setDescription(desc);
  }, { channelId: newId || oldId });
}

export async function logModAction(guild, modCase) {
  if (!guild || !modCase) return;
  const actionLabels = {
    warn: 'Cảnh cáo',
    timeout: 'Hạn chế nhắn/thoại (Timeout)',
    kick: 'Đuổi khỏi máy chủ (Kick)',
    ban: 'Cấm vĩnh viễn (Ban)',
    automod: 'AutoMod tự động xử lý',
    purge: 'Xóa hàng loạt tin nhắn',
    lock: 'Khóa kênh chat',
    unlock: 'Mở khóa kênh chat',
  };
  await sendServerLog(guild, 'moderation', embed => {
    embed.setTitle(`⚑ Hồ sơ kiểm duyệt #${modCase.caseNumber} · ${actionLabels[modCase.action] || modCase.action}`)
      .addFields(
        { name: 'Đối tượng', value: /^\d{17,20}$/.test(modCase.targetId) ? `<@${modCase.targetId}>` : modCase.targetTag || modCase.targetId, inline: true },
        { name: 'Người thực hiện', value: `<@${modCase.moderatorId}>`, inline: true },
        ...(modCase.durationMinutes ? [{ name: 'Thời lượng', value: `${modCase.durationMinutes} phút`, inline: true }] : []),
        { name: 'Lý do', value: clip(modCase.reason, 500) },
      );
  });
}
