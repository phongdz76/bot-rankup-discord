import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireLogin, requireGuildManager, csrfProtection } from '../middleware/auth.js';
import { getGuildConfig, saveGuildConfig } from '../../services/guildConfig.js';
import { getDefaultGuildConfig } from '../../config/index.js';
import { getGuildLeaderboard } from '../../services/roleSync.js';
import { getSeasonLeaderboard, getSeasonHistory } from '../../services/seasons.js';
import { getAchievementSummary } from '../../services/achievements.js';
import { isSafeGameRole, publishGameRolePanel } from '../../services/gameRoles.js';
import { sendTestWelcomeMessage } from '../../core/welcome.js';
import {
  listReactionRolePanels,
  saveReactionRolePanel,
  deleteReactionRolePanel,
  publishReactionRolePanel,
} from '../../services/reactionRoles.js';
import {
  listCustomMessages,
  saveCustomMessage,
  deleteCustomMessage,
  sendCustomMessage,
} from '../../services/customMessages.js';
import { listModCases } from '../../services/moderation.js';

export function settingsRoutes(client) {
  const router = Router();
  router.use('/api/guilds/:id', requireLogin,
    rateLimit({ windowMs: 60000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false }),
    requireGuildManager(client));
  const route = handler => async (req, res, next) => { try { await handler(req, res); } catch (error) { next(error); } };

  router.get('/api/guilds/:id/settings', route(async (req, res) => {
    await req.guild.channels.fetch();
    await req.guild.emojis?.fetch?.().catch(() => null);
    const me = await req.guild.members.fetchMe();
    const settings = await getGuildConfig(req.guild.id);
    const safeRoles = [...req.guild.roles.cache.values()]
      .filter(r => r.id !== req.guild.id && isSafeGameRole(r) && me.permissions.has('ManageRoles'))
      .map(r => ({ id: r.id, name: r.name }));
    const emojis = [...(req.guild.emojis?.cache?.values?.() || [])].map(e => ({
      id: e.id,
      name: e.name,
      animated: Boolean(e.animated),
      mention: `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`,
    }));
    res.json({
      settings,
      channels: [...req.guild.channels.cache.values()].map(ch => ({ id: ch.id, name: ch.name, type: ch.type })),
      roles: [...req.guild.roles.cache.values()].filter(r => r.id !== req.guild.id && !r.managed && r.editable && me.permissions.has('ManageRoles'))
        .map(r => ({ id: r.id, name: r.name })),
      excludedRoleOptions: [...req.guild.roles.cache.values()].filter(r => r.id !== req.guild.id).map(r => ({ id: r.id, name: r.name })),
      gameRoleOptions: safeRoles.filter(r => ![...settings.roleRewards, ...(settings.roleBaselines || [])].some(item => item.roleId === r.id)),
      joinRoleOptions: safeRoles,
      emojis,
    });
  }));

  router.post('/api/guilds/:id/settings', csrfProtection, route(async (req, res) => {
    res.json({ settings: await saveGuildConfig(req.guild, req.body.settings, req.body.revision) });
  }));

  router.post('/api/guilds/:id/reset', csrfProtection, route(async (req, res) => {
    if (req.body.confirm !== true) return res.status(400).json({ error: 'Cần xác nhận đặt lại cấu hình.' });
    res.json({ settings: await saveGuildConfig(req.guild, getDefaultGuildConfig(req.guild.id), req.body.revision) });
  }));

  router.post('/api/guilds/:id/welcome/test', csrfProtection, route(async (req, res) => {
    if (!client.isReady()) return res.status(503).json({ error: 'Bot chưa kết nối Discord.' });
    res.json(await sendTestWelcomeMessage(req.guild, req.body.type, req.user.id));
  }));

  router.get('/api/guilds/:id/leaderboard', route(async (req, res) => {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const period = req.query.period || 'all';
    if (period === 'all') {
      if (req.query.season) return res.status(400).json({ error: 'Chọn tuần hoặc tháng để xem mùa cũ.' });
      return res.json(await getGuildLeaderboard(req.guild, page));
    }
    res.json(await getSeasonLeaderboard(req.guild.id, period, page, req.query.season));
  }));

  router.get('/api/guilds/:id/seasons', route(async (req, res) => {
    res.json({ seasons: await getSeasonHistory(req.guild.id, req.query.period || 'week') });
  }));

  router.get('/api/guilds/:id/achievements', route(async (req, res) => {
    res.json({ achievements: await getAchievementSummary(req.guild.id) });
  }));

  router.post('/api/guilds/:id/game-roles/panel', csrfProtection, route(async (req, res) => {
    if (!client.isReady()) return res.status(503).json({ error: 'Bot chưa kết nối Discord.' });
    res.json(await publishGameRolePanel(req.guild, req.body.channelId));
  }));

  // Reaction Roles (giống Sapphire)
  router.get('/api/guilds/:id/reaction-roles', route(async (req, res) => {
    res.json({ panels: await listReactionRolePanels(req.guild.id) });
  }));
  router.post('/api/guilds/:id/reaction-roles', csrfProtection, route(async (req, res) => {
    const panel = await saveReactionRolePanel(req.guild, req.body.panel, req.body.panelId || null);
    res.json({ panel });
  }));
  router.delete('/api/guilds/:id/reaction-roles/:panelId', csrfProtection, route(async (req, res) => {
    await deleteReactionRolePanel(req.guild.id, req.params.panelId);
    res.json({ ok: true });
  }));
  router.post('/api/guilds/:id/reaction-roles/:panelId/publish', csrfProtection, route(async (req, res) => {
    if (!client.isReady()) return res.status(503).json({ error: 'Bot chưa kết nối Discord.' });
    res.json(await publishReactionRolePanel(req.guild, req.params.panelId, req.body.channelId, { editExisting: req.body.editExisting !== false }));
  }));

  // Custom Messages & Embed Builder (giống Sapphire)
  router.get('/api/guilds/:id/custom-messages', route(async (req, res) => {
    res.json({ messages: await listCustomMessages(req.guild.id) });
  }));
  router.post('/api/guilds/:id/custom-messages', csrfProtection, route(async (req, res) => {
    const template = await saveCustomMessage(req.guild.id, req.body.template, req.body.templateId || null);
    res.json({ template });
  }));
  router.delete('/api/guilds/:id/custom-messages/:msgId', csrfProtection, route(async (req, res) => {
    await deleteCustomMessage(req.guild.id, req.params.msgId);
    res.json({ ok: true });
  }));
  router.post('/api/guilds/:id/custom-messages/:msgId/send', csrfProtection, route(async (req, res) => {
    if (!client.isReady()) return res.status(503).json({ error: 'Bot chưa kết nối Discord.' });
    res.json(await sendCustomMessage(req.guild, req.params.msgId, req.body.channelId, req.body.messageId || null));
  }));

  // Moderation & AutoMod Cases
  router.get('/api/guilds/:id/mod-cases', route(async (req, res) => {
    res.json({ cases: await listModCases(req.guild.id, { limit: 30 }) });
  }));

  return router;
}
