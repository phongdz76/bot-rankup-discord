import { PermissionFlagsBits } from 'discord.js';
import { getGuildConfig } from './guildConfig.js';
import { createModCase } from './moderation.js';

const INVITE_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i;
const URL_REGEX = /https?:\/\/([^\s/$.?#].[^\s]*)/gi;

// Bộ nhớ tạm phát hiện spam theo cửa sổ trượt: key = guildId:userId -> timestamps[]
const spamTracker = new Map();

export function resetSpamTracker() {
  spamTracker.clear();
}

function extractUrls(content) {
  const urls = [];
  let match;
  URL_REGEX.lastIndex = 0;
  while ((match = URL_REGEX.exec(content)) !== null) {
    try {
      const parsed = new URL(match[0]);
      urls.push(parsed.hostname.toLowerCase().replace(/^www\./, ''));
    } catch { /* bỏ qua URL không hợp lệ */ }
  }
  return urls;
}

function domainAllowed(hostname, allowedDomains) {
  return allowedDomains.some(domain => {
    const clean = domain.toLowerCase().replace(/^www\./, '');
    return hostname === clean || hostname.endsWith(`.${clean}`);
  });
}

export function evaluateAutoModRules(message, autoMod, now = Date.now()) {
  if (!autoMod?.enabled) return null;
  const content = message.content || '';
  const lowered = content.toLowerCase();

  if (autoMod.blockInvites && INVITE_REGEX.test(content)) {
    return { rule: 'invite', reason: 'Gửi đường dẫn mời máy chủ Discord không được phép' };
  }

  if (autoMod.blockLinks && content) {
    const hosts = extractUrls(content);
    const blockedHost = hosts.find(host => !domainAllowed(host, autoMod.allowedDomains || []));
    if (blockedHost) {
      return { rule: 'link', reason: `Gửi liên kết không nằm trong danh sách cho phép (${blockedHost})` };
    }
  }

  if (autoMod.badWords?.length && lowered) {
    const matched = autoMod.badWords.find(word => word && lowered.includes(word.toLowerCase()));
    if (matched) {
      return { rule: 'badword', reason: 'Sử dụng từ ngữ bị cấm trong máy chủ' };
    }
  }

  if (autoMod.maxMentions > 0) {
    const mentionCount = (message.mentions?.users?.size || 0) + (message.mentions?.roles?.size || 0);
    if (mentionCount >= autoMod.maxMentions) {
      return { rule: 'mentions', reason: `Gắn thẻ quá nhiều cùng lúc (${mentionCount}/${autoMod.maxMentions})` };
    }
  }

  if (autoMod.spamEnabled && message.author?.id) {
    const key = `${message.guildId || 'g'}:${message.author.id}`;
    const windowMs = (autoMod.spamWindowSeconds || 5) * 1000;
    const recent = (spamTracker.get(key) || []).filter(ts => now - ts <= windowMs);
    recent.push(now);
    spamTracker.set(key, recent);
    if (spamTracker.size > 5000) {
      const oldestKey = spamTracker.keys().next().value;
      spamTracker.delete(oldestKey);
    }
    if (recent.length >= (autoMod.spamMaxMessages || 5)) {
      spamTracker.set(key, []);
      return { rule: 'spam', reason: `Gửi tin nhắn quá nhanh (${autoMod.spamMaxMessages} tin trong ${autoMod.spamWindowSeconds}s)` };
    }
  }

  return null;
}

export async function handleAutoModMessage(message, now = Date.now()) {
  if (!message?.guild || !message.author || message.author.bot || message.system) return false;
  const settings = await getGuildConfig(message.guild.id);
  const autoMod = settings.autoMod;
  if (!autoMod?.enabled) return false;

  const member = message.member;
  if (member?.permissions?.has(PermissionFlagsBits.Administrator) || member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
    return false;
  }
  if (autoMod.ignoredChannels?.includes(message.channelId) || autoMod.ignoredChannels?.includes(message.channel?.parentId)) {
    return false;
  }
  if (autoMod.ignoredRoles?.length && member?.roles?.cache?.some(role => autoMod.ignoredRoles.includes(role.id))) {
    return false;
  }

  const violation = evaluateAutoModRules(message, autoMod, now);
  if (!violation) return false;

  if (message.deletable !== false && message.delete) {
    await message.delete().catch(() => null);
  }

  let durationMinutes = null;
  if (autoMod.action === 'timeout' && member?.moderatable !== false && member?.timeout) {
    durationMinutes = autoMod.timeoutMinutes || 5;
    await member.timeout(durationMinutes * 60_000, `[AutoMod] ${violation.reason}`).catch(() => null);
  }

  const botUser = message.client?.user;
  await createModCase({
    guild: message.guild,
    action: 'automod',
    targetId: message.author.id,
    targetTag: message.author.tag || message.author.username,
    moderatorId: botUser?.id || 'automod',
    moderatorTag: botUser?.tag || 'Hutao-Chan AutoMod',
    reason: violation.reason,
    durationMinutes,
  });

  if (message.channel?.send) {
    const extra = durationMinutes ? ` Bạn bị tạm khóa nhắn tin ${durationMinutes} phút.` : '';
    const notice = await message.channel.send({
      content: `⚑ <@${message.author.id}>: ${violation.reason}.${extra}`,
      allowedMentions: { parse: [], users: [message.author.id] },
    }).catch(() => null);
    if (notice?.delete) {
      setTimeout(() => notice.delete().catch(() => null), 8000).unref();
    }
  }

  return true;
}
