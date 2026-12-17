import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { CustomMessage } from '../models/CustomMessage.js';
import { SettingsError, textChannelTypes } from './guildConfig.js';
import { config } from '../config/index.js';

const idPattern = /^\d{17,20}$/;
const hexColorPattern = /^#[0-9a-f]{6}$/i;
const assert = (cond, msg, status = 400) => { if (!cond) throw new SettingsError(msg, status); };

function validateHttpsUrl(value, label) {
  if (!value) return '';
  const trimmed = String(value).trim();
  assert(trimmed.length <= 500, `${label}: tối đa 500 ký tự.`);
  let parsed;
  try { parsed = new URL(trimmed); } catch { throw new SettingsError(`${label}: URL không hợp lệ.`); }
  assert(parsed.protocol === 'https:', `${label}: chỉ chấp nhận đường dẫn HTTPS.`);
  return trimmed;
}

export function validateCustomMessageInput(input) {
  assert(input && typeof input === 'object', 'Dữ liệu mẫu tin nhắn không hợp lệ.');
  const name = String(input.name || '').trim();
  assert(name.length >= 1 && name.length <= 100, 'Tên mẫu phải từ 1–100 ký tự.');
  const content = String(input.content || '').trim();
  assert(content.length <= 2000, 'Nội dung ngoài khung tối đa 2000 ký tự.');
  const useEmbed = input.useEmbed !== false;
  const rawEmbed = input.embed || {};
  const title = String(rawEmbed.title || '').trim();
  const description = String(rawEmbed.description || '').trim();
  const color = rawEmbed.color ? String(rawEmbed.color).trim().toLowerCase() : config.theme.color;
  const imageUrl = validateHttpsUrl(rawEmbed.imageUrl, 'Ảnh lớn (Image)');
  const thumbnailUrl = validateHttpsUrl(rawEmbed.thumbnailUrl, 'Ảnh nhỏ (Thumbnail)');
  const footerText = String(rawEmbed.footerText || '').trim();

  assert(title.length <= 256, 'Tiêu đề Embed tối đa 256 ký tự.');
  assert(description.length <= 4000, 'Mô tả Embed tối đa 4000 ký tự.');
  assert(hexColorPattern.test(color), 'Mã màu phải theo định dạng #RRGGBB.');
  assert(footerText.length <= 200, 'Chân trang Embed tối đa 200 ký tự.');

  const rawFields = Array.isArray(rawEmbed.fields) ? rawEmbed.fields : [];
  assert(rawFields.length <= 10, 'Tối đa 10 mục con (fields) trong một Embed.');
  const fields = rawFields
    .filter(f => f && (String(f.name || '').trim() || String(f.value || '').trim()))
    .map(f => {
      const fName = String(f.name || '').trim();
      const fValue = String(f.value || '').trim();
      assert(fName.length >= 1 && fName.length <= 256, 'Tiêu đề mục con phải từ 1–256 ký tự.');
      assert(fValue.length >= 1 && fValue.length <= 1024, 'Nội dung mục con phải từ 1–1024 ký tự.');
      return { name: fName, value: fValue, inline: Boolean(f.inline) };
    });

  const hasEmbedContent = Boolean(title || description || imageUrl || thumbnailUrl || fields.length);
  assert(content || (useEmbed && hasEmbedContent), 'Hãy nhập nội dung tin nhắn hoặc ít nhất một thành phần trong khung Embed.');

  return {
    name,
    content,
    useEmbed,
    embed: { title, description, color, imageUrl, thumbnailUrl, footerText, fields },
  };
}

export function buildCustomMessagePayload(template) {
  const payload = { allowedMentions: { parse: [] } };
  if (template.content) payload.content = template.content;
  if (template.useEmbed) {
    const e = template.embed || {};
    const embed = new EmbedBuilder().setColor(hexColorPattern.test(e.color || '') ? e.color : config.theme.color);
    if (e.title) embed.setTitle(e.title);
    if (e.description) embed.setDescription(e.description);
    if (e.imageUrl) embed.setImage(e.imageUrl);
    if (e.thumbnailUrl) embed.setThumbnail(e.thumbnailUrl);
    if (e.footerText) embed.setFooter({ text: e.footerText });
    if (e.fields?.length) {
      embed.addFields(e.fields.map(f => ({ name: f.name, value: f.value, inline: Boolean(f.inline) })));
    }
    if (e.title || e.description || e.imageUrl || e.thumbnailUrl || e.fields?.length) {
      payload.embeds = [embed];
    }
  }
  return payload;
}

export async function listCustomMessages(guildId) {
  return CustomMessage.find({ guildId }).sort({ updatedAt: -1 }).lean();
}

export async function saveCustomMessage(guildId, input, messageTemplateId = null) {
  const validated = validateCustomMessageInput(input);
  if (messageTemplateId) {
    const updated = await CustomMessage.findOneAndUpdate(
      { _id: messageTemplateId, guildId },
      { $set: validated },
      { new: true, runValidators: true },
    ).lean();
    assert(updated, 'Không tìm thấy mẫu tin nhắn.', 404);
    return updated;
  }
  const count = await CustomMessage.countDocuments({ guildId });
  assert(count < 50, 'Mỗi máy chủ tối đa 50 mẫu tin nhắn.');
  const created = await CustomMessage.create({ guildId, ...validated });
  return created.toObject();
}

export async function deleteCustomMessage(guildId, messageTemplateId) {
  const deleted = await CustomMessage.findOneAndDelete({ _id: messageTemplateId, guildId }).lean();
  assert(deleted, 'Không tìm thấy mẫu tin nhắn.', 404);
  return deleted;
}

export async function sendCustomMessage(guild, messageTemplateId, channelId, existingMessageId = null) {
  assert(channelId && idPattern.test(channelId), 'Hãy chọn kênh để gửi tin nhắn.');
  assert(!existingMessageId || idPattern.test(existingMessageId), 'ID tin nhắn cần sửa không hợp lệ.');
  const template = await CustomMessage.findOne({ _id: messageTemplateId, guildId: guild.id });
  assert(template, 'Không tìm thấy mẫu tin nhắn.', 404);

  await guild.channels.fetch();
  const me = await guild.members.fetchMe();
  const channel = guild.channels.cache.get(channelId);
  assert(channel && textChannelTypes.includes(channel.type), 'Hãy chọn kênh văn bản thuộc máy chủ này.');
  const perms = channel.permissionsFor(me);
  const req = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
  if (template.useEmbed) req.push(PermissionFlagsBits.EmbedLinks);
  assert(perms?.has(req), `Bot thiếu quyền xem/gửi tin trong #${channel.name}.`);

  const payload = buildCustomMessagePayload(template);
  let sent;
  if (existingMessageId) {
    const existing = await channel.messages.fetch(existingMessageId).catch(() => null);
    assert(existing, 'Không tìm thấy tin nhắn với ID đã nhập trong kênh này.', 404);
    assert(existing.author?.id === guild.client.user?.id, 'Chỉ có thể chỉnh sửa tin nhắn do chính Hutao-Chan gửi.');
    sent = await existing.edit(payload);
  } else {
    sent = await channel.send(payload);
  }

  template.lastChannelId = channelId;
  template.lastMessageId = sent.id;
  await template.save();

  return {
    template: template.toObject(),
    messageId: sent.id,
    channelId,
    url: sent.url || `https://discord.com/channels/${guild.id}/${channelId}/${sent.id}`,
  };
}
