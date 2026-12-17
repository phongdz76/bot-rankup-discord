(() => {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'vi';
  const dict = (window.HUTAO_I18N && window.HUTAO_I18N[lang]) || (window.HUTAO_I18N && window.HUTAO_I18N.vi) || {};
  const tr = (key, vars) => {
    const value = dict[key];
    if (typeof value !== 'string') return value ?? key;
    if (!vars) return value;
    return value.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  };
  const locale = dict.locale || 'vi-VN';

  const retryLink = document.querySelector('[data-discord-retry-at]');
  if (retryLink) {
    const retryAt = Number(retryLink.dataset.discordRetryAt);
    const updateRetry = () => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      retryLink.setAttribute('aria-disabled', String(seconds > 0));
      const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      retryLink.textContent = seconds ? tr('retryIn', { time: clock }) : tr('reloadList');
      if (seconds) setTimeout(updateRetry, 1000);
    };
    retryLink.addEventListener('click', event => { if (Date.now() < retryAt) event.preventDefault(); });
    updateRetry();
  }
  const root = document.querySelector('[data-settings-guild]');
  if (!root) return;
  const form = document.querySelector('#settings-form');
  const endpoint = `/api/guilds/${root.dataset.settingsGuild}`;
  const csrf = document.querySelector('meta[name=csrf-token]').content;
  const toast = document.querySelector('#toast');
  const status = document.querySelector('#save-status');
  const saveBar = document.querySelector('#settings-save-bar');
  const saveButton = document.querySelector('#save-settings');
  const discardButton = document.querySelector('#discard-settings');
  let current, roles = [], gameRoleOptions = [], joinRoleOptions = [], guildEmojis = [], timer, dirty = false, saving = false, savedSnapshot = '', saveError = '';
  const field = name => form.elements.namedItem(name);
  const commaListFields = new Set(['autoMod.allowedDomains', 'autoMod.badWords']);
  const stringEmptyFields = new Set(['welcome.title', 'welcome.color', 'welcome.imageUrl', 'goodbye.title', 'goodbye.color', 'goodbye.imageUrl']);
  function notify(message, error = false) {
    toast.textContent = message; toast.classList.toggle('error', error); toast.hidden = false;
    clearTimeout(timer); timer = setTimeout(() => { toast.hidden = true; }, 6000);
  }
  async function request(path, options = {}) {
    const response = await fetch(endpoint + path, {
      ...options, headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
    });
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(tr('sessionExpired'));
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || tr('requestFailed'));
    return body;
  }
  function option(value, text) { const item = document.createElement('option'); item.value = value; item.textContent = text; return item; }
  function getPath(object, path) { return path.split('.').reduce((value, key) => value?.[key], object); }
  function setPath(object, path, value) {
    const parts = path.split('.'); const key = parts.pop();
    parts.reduce((target, part) => { if (!target[part] || typeof target[part] !== 'object') target[part] = {}; return target[part]; }, object)[key] = value;
  }
  function formSnapshot() {
    return JSON.stringify({
      fields: [...form.elements].filter(input => input.name).map(input => [input.name,
        input.type === 'checkbox' ? input.checked : input.multiple ? [...input.selectedOptions].map(item => item.value) : input.value]),
      rewards: [...form.querySelectorAll('.role-row')].map(row => [row.querySelector('[data-reward-level]').value, row.querySelector('[data-reward-role]').value]),
      games: [...form.querySelectorAll('.game-role-row')].map(row => [row.querySelector('[data-game-label]').value, row.querySelector('[data-game-role]').value]),
    });
  }
  function renderSaveState() {
    saveBar.hidden = !dirty && !saving;
    document.body.classList.toggle('has-unsaved-settings', !saveBar.hidden);
    saveBar.setAttribute('aria-busy', String(saving));
    status.textContent = saving ? tr('saving') : saveError || (dirty ? tr('unsaved') : tr('allSaved'));
    saveButton.disabled = saving || !dirty;
    discardButton.disabled = saving;
  }
  function markDirty() {
    dirty = formSnapshot() !== savedSnapshot;
    saveError = '';
    renderSaveState();
  }
  function renderPreviewText(element, text) {
    element.replaceChildren(...text.split(/(\*\*[\s\S]+?\*\*)/g).filter(Boolean).map(part => {
      if (!part.startsWith('**') || !part.endsWith('**')) return document.createTextNode(part);
      const strong = document.createElement('strong'); strong.textContent = part.slice(2, -2); return strong;
    }));
  }
  function updatePreview() {
    for (const key of ['welcome', 'goodbye']) {
      const variables = { user: tr('sampleUser'), username: tr('sampleUsername'), server: document.querySelector('h1').textContent.replace(/\.$/, ''), memberCount: '128' };
      const preview = document.querySelector(`[data-preview=${key}]`);
      renderPreviewText(preview, field(`${key}.message`).value.replace(/\{(user|username|server|memberCount)\}/g, (_, token) => variables[token]));
      document.querySelector(`[data-preview-format=${key}]`).textContent = field(`${key}.useEmbed`).checked ? tr('formatEmbed') : tr('formatPlain');
    }
  }
  function roleRow(reward = { level: 0, roleId: '' }) {
    const row = document.createElement('div'); row.className = 'role-row';
    const levelLabel = document.createElement('label'); levelLabel.textContent = tr('levelRequired');
    const level = document.createElement('input'); level.type = 'number'; level.min = 0; level.max = 100000; level.required = true; level.value = reward.level; level.dataset.rewardLevel = '';
    levelLabel.append(level);
    const roleLabel = document.createElement('label'); roleLabel.textContent = tr('roleReceived');
    const select = document.createElement('select'); select.required = true; select.dataset.rewardRole = ''; select.append(option('', tr('chooseRole')));
    for (const role of roles) select.append(option(role.id, role.name));
    if (reward.roleId && !roles.some(role => role.id === reward.roleId)) select.append(option(reward.roleId, `${reward.roleName || reward.roleId} (${tr('unavailable')})`));
    select.value = reward.roleId; roleLabel.append(select);
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = tr('remove'); remove.className = 'remove-role'; remove.setAttribute('aria-label', tr('removeRewardAria'));
    remove.addEventListener('click', () => { row.remove(); markDirty(); });
    row.append(levelLabel, roleLabel, remove); document.querySelector('#role-rewards').append(row);
  }
  function populate(settings) {
    settings.gameRoles ||= { enabled: false, mode: 'multiple', roles: [] };
    settings.joinRoles ||= [];
    settings.autoMod = {
      enabled: false, blockInvites: false, blockLinks: false, allowedDomains: [], badWords: [],
      spamEnabled: false, spamMaxMessages: 5, spamWindowSeconds: 5, maxMentions: 0,
      action: 'delete', timeoutMinutes: 5, ignoredChannels: [], ignoredRoles: [],
      ...(settings.autoMod || {}),
    };
    settings.logging = {
      enabled: false, channelId: null, ignoredChannels: [],
      ...(settings.logging || {}),
      events: {
        messageDelete: true, messageEdit: true, memberJoin: true, memberLeave: true,
        memberRoleUpdate: true, voiceActivity: true, moderation: true,
        ...(settings.logging?.events || {}),
      },
    };
    current = settings;
    for (const input of form.elements) {
      if (!input.name) continue;
      const value = getPath(settings, input.name);
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else if (input.multiple) {
        for (const item of input.options) item.selected = (value || []).includes(item.value);
      } else if (commaListFields.has(input.name)) {
        input.value = Array.isArray(value) ? value.join(', ') : (value ?? '');
      } else input.value = value ?? '';
    }
    document.querySelector('#role-rewards').replaceChildren();
    settings.roleRewards.forEach(roleRow);
    document.querySelector('#game-roles').replaceChildren();
    settings.gameRoles.roles.forEach(gameRoleRow);
    for (const list of document.querySelectorAll('[data-choice-list]')) {
      const select = field(list.dataset.choiceList); list.replaceChildren();
      if (!select.options.length) list.textContent = tr('noOptions');
      for (const item of select.options) {
        const label = document.createElement('label'); label.className = 'choice-option';
        const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = item.selected;
        checkbox.addEventListener('change', () => { item.selected = checkbox.checked; markDirty(); });
        const text = document.createElement('span'); text.textContent = item.textContent;
        label.append(checkbox, text); list.append(label);
      }
    }
    savedSnapshot = formSnapshot(); dirty = false; saveError = '';
    renderSaveState();
    updatePreview();
  }
  let leaderboardPage = 1, leaderboardTotalPages = 1, leaderboardLoading = false;
  const leaderboardPeriod = document.querySelector('#leaderboard-period');
  const leaderboardSeason = document.querySelector('#leaderboard-season');
  const pagination = document.querySelector('#leaderboard-pagination');
  const previousPage = document.querySelector('#leaderboard-prev');
  const nextPage = document.querySelector('#leaderboard-next');
  const refreshLeaderboard = document.querySelector('#refresh-leaderboard');
  function updatePageButtons() {
    previousPage.disabled = leaderboardLoading || leaderboardPage <= 1;
    nextPage.disabled = leaderboardLoading || leaderboardPage >= leaderboardTotalPages;
    refreshLeaderboard.disabled = leaderboardLoading;
    leaderboardPeriod.disabled = leaderboardLoading;
    leaderboardSeason.disabled = leaderboardLoading;
    for (const button of document.querySelectorAll('#leaderboard-pages button')) button.disabled = leaderboardLoading;
  }
  function renderPageNumbers() {
    const list = document.querySelector('#leaderboard-pages');
    const restoreFocus = list.contains(document.activeElement); list.replaceChildren();
    const pages = leaderboardTotalPages <= 5
      ? Array.from({ length: leaderboardTotalPages }, (_, index) => index + 1)
      : [...new Set([1, leaderboardPage - 1, leaderboardPage, leaderboardPage + 1, leaderboardTotalPages])]
        .filter(page => page >= 1 && page <= leaderboardTotalPages).sort((a, b) => a - b);
    let previous = 0;
    for (const page of pages) {
      if (previous && page - previous > 1) {
        const gap = document.createElement('span'); gap.className = 'pagination-gap'; gap.textContent = '…'; gap.setAttribute('aria-hidden', 'true'); list.append(gap);
      }
      const button = document.createElement('button'); button.type = 'button'; button.className = 'button secondary page-number';
      button.textContent = page; button.setAttribute('aria-label', tr('pageLabel', { page }));
      if (page === leaderboardPage) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { if (page !== leaderboardPage) void leaderboard(page); }); list.append(button); previous = page;
    }
    if (restoreFocus) list.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
  }
  async function leaderboard(requestedPage = leaderboardPage) {
    if (leaderboardLoading) return;
    leaderboardLoading = true; updatePageButtons();
    const container = document.querySelector('#leaderboard');
    if (!container.querySelector('table')) container.textContent = tr('loading');
    container.setAttribute('aria-busy', 'true');
    try {
      const period = leaderboardPeriod.value;
      const query = new URLSearchParams({ page: requestedPage, period });
      if (leaderboardSeason.value && period !== 'all') query.set('season', leaderboardSeason.value);
      const { entries, memberCount, page, pageSize, totalPages, season } = await request(`/leaderboard?${query}`);
      leaderboardPage = page; leaderboardTotalPages = totalPages;
      container.replaceChildren();
      if (!entries.length) { pagination.hidden = true; container.textContent = tr('noActivity'); return; }
      const table = document.createElement('table');
      const head = document.createElement('thead'); const header = document.createElement('tr');
      for (const label of (period === 'all' ? dict.lbHeadersAll : dict.lbHeadersSeason)) { const th = document.createElement('th'); th.textContent = label; header.append(th); }
      head.append(header); const body = document.createElement('tbody');
      for (const entry of entries) {
        const row = document.createElement('tr');
        const values = period === 'all' ? [`#${entry.rank}`, entry.username, entry.level, entry.xp.toLocaleString(locale)]
          : [`#${entry.rank}`, entry.username, entry.xp.toLocaleString(locale)];
        for (const [index, value] of values.entries()) {
          const cell = document.createElement('td'); cell.textContent = value;
          if (index === 1 && entry.roleName) { const role = document.createElement('small'); role.className = 'leaderboard-role'; role.textContent = entry.roleName; cell.append(role); }
          row.append(cell);
        }
        body.append(row);
      }
      const summary = document.createElement('p'); summary.className = 'field-help';
      summary.textContent = period === 'all' ? tr('lbSummaryAll')
        : tr('lbSummarySeason', { date: season.date, status: season.closedAt ? tr('seasonClosed') : tr('seasonActive') });
      table.append(head, body); container.append(summary, table);
      document.querySelector('#leaderboard-range').textContent = tr('membersRange', { from: (page - 1) * pageSize + 1, to: (page - 1) * pageSize + entries.length, total: memberCount });
      document.querySelector('#leaderboard-page').textContent = tr('pageSummary', { page, total: totalPages });
      renderPageNumbers();
      pagination.hidden = false;
    } catch (error) {
      if (container.querySelector('table')) notify(error.message, true);
      else { pagination.hidden = true; container.textContent = error.message; }
    }
    finally { leaderboardLoading = false; container.setAttribute('aria-busy', 'false'); updatePageButtons(); }
  }
  const tabs = [...document.querySelectorAll('[data-tab]')];
  function selectTab(tab) {
    for (const button of tabs) { const selected = button === tab; button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1; }
    for (const panel of document.querySelectorAll('.tab-panel')) panel.hidden = panel.id !== `panel-${tab.dataset.tab}`;
    if (tab.dataset.tab === 'leaderboard') void leaderboard();
    if (tab.dataset.tab === 'achievements') void achievements();
    if (tab.dataset.tab === 'reaction-roles') void loadReactionRoles();
    if (tab.dataset.tab === 'messages') void loadCustomMessages();
    if (tab.dataset.tab === 'automod') void loadModCases();
  }
  document.addEventListener('click', event => {
    const toggleBtn = event.target.closest('.guide-toggle-btn');
    if (toggleBtn) {
      const targetId = toggleBtn.dataset.guideTarget;
      const guideBox = document.getElementById(targetId);
      if (!guideBox) return;
      const isExpanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      toggleBtn.setAttribute('aria-expanded', String(!isExpanded));
      guideBox.hidden = isExpanded;
      return;
    }
    const closeBtn = event.target.closest('.close-guide-btn');
    if (closeBtn) {
      const targetId = closeBtn.dataset.closeTarget;
      const guideBox = document.getElementById(targetId);
      if (!guideBox) return;
      guideBox.hidden = true;
      const toggleBtn = document.querySelector(`[data-guide-target="${targetId}"]`);
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    }
  });
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      let target;
      if (['ArrowDown', 'ArrowRight'].includes(event.key)) target = tabs[(index + 1) % tabs.length];
      if (['ArrowUp', 'ArrowLeft'].includes(event.key)) target = tabs[(index + tabs.length - 1) % tabs.length];
      if (event.key === 'Home') target = tabs[0];
      if (event.key === 'End') target = tabs.at(-1);
      if (target) { event.preventDefault(); target.focus(); selectTab(target); }
    });
  });
  const configChanged = event => {
    if (!event.target.name && !event.target.closest('.role-row, .game-role-row')) return;
    markDirty(); updatePreview();
  };
  form.addEventListener('input', configChanged);
  form.addEventListener('change', configChanged);
  document.querySelector('#add-role').addEventListener('click', () => { roleRow(); markDirty(); });
  function gameRoleRow(game = { roleId: '', label: '' }) {
    const row = document.createElement('div'); row.className = 'game-role-row';
    const nameLabel = document.createElement('label'); nameLabel.textContent = tr('gameName');
    const name = document.createElement('input'); name.dataset.gameLabel = ''; name.maxLength = 80; name.required = true; name.value = game.label; name.placeholder = tr('gamePlaceholder'); nameLabel.append(name);
    const roleLabel = document.createElement('label'); roleLabel.textContent = tr('gameRole');
    const select = document.createElement('select'); select.dataset.gameRole = ''; select.required = true; select.append(option('', tr('chooseGameRole')));
    for (const role of gameRoleOptions) select.append(option(role.id, role.name));
    if (game.roleId && !gameRoleOptions.some(role => role.id === game.roleId)) select.append(option(game.roleId, `${game.label} (${tr('checkRolePerms')})`));
    select.value = game.roleId; roleLabel.append(select);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-role'; remove.textContent = tr('remove'); remove.setAttribute('aria-label', tr('removeGameAria'));
    remove.addEventListener('click', () => { row.remove(); markDirty(); });
    row.append(nameLabel, roleLabel, remove); document.querySelector('#game-roles').append(row);
  }
  document.querySelector('#add-game-role').addEventListener('click', () => {
    if (document.querySelectorAll('.game-role-row').length >= 25) return notify(tr('maxGames'), true);
    gameRoleRow(); markDirty();
  });
  async function achievements() {
    const container = document.querySelector('#achievement-catalog'); container.textContent = tr('loadingBadges');
    try {
      const result = await request('/achievements'); container.replaceChildren();
      for (const badge of result.achievements) {
        const article = document.createElement('article');
        const title = document.createElement('h3'); title.textContent = `${badge.icon} ${badge.name}`;
        const description = document.createElement('p'); description.textContent = badge.description;
        const count = document.createElement('small'); count.className = 'muted'; count.textContent = tr('unlockedCount', { count: badge.count.toLocaleString(locale) });
        article.append(title, description, count); container.append(article);
      }
    } catch (error) { container.textContent = error.message; }
  }
  leaderboardPeriod.addEventListener('change', async () => {
    leaderboardSeason.replaceChildren(option('', tr('currentSeason')));
    document.querySelector('#leaderboard-season-label').hidden = leaderboardPeriod.value === 'all';
    if (leaderboardPeriod.value !== 'all') {
      leaderboardLoading = true; updatePageButtons();
      try {
        const { seasons } = await request(`/seasons?period=${leaderboardPeriod.value}`);
        for (const season of seasons) leaderboardSeason.append(option(season.key.slice(season.period.length + 1), `${season.key.slice(season.period.length + 1)} · ${tr('seasonClosed')}`));
      } catch (error) { notify(error.message, true); }
      finally { leaderboardLoading = false; updatePageButtons(); }
    }
    void leaderboard(1);
  });
  leaderboardSeason.addEventListener('change', () => leaderboard(1));
  document.querySelector('#publish-game-panel').addEventListener('click', async () => {
    if (dirty) return notify(tr('saveBeforePublish'), true);
    const channelId = document.querySelector('#game-panel-channel').value;
    if (!channelId) return notify(tr('choosePanelChannel'), true);
    const button = document.querySelector('#publish-game-panel'); button.disabled = true;
    const result = document.querySelector('#game-panel-status'); result.textContent = tr('publishingPanel');
    try {
      const { url } = await request('/game-roles/panel', { method: 'POST', body: JSON.stringify({ channelId }) });
      const link = document.createElement('a'); link.href = url; link.textContent = tr('openInDiscord'); link.target = '_blank'; link.rel = 'noopener noreferrer'; result.replaceChildren(link);
    } catch (error) { result.textContent = error.message; }
    finally { button.disabled = false; }
  });
  for (const button of document.querySelectorAll('[data-insert-token]')) {
    button.addEventListener('click', () => {
      const message = field(button.dataset.messageTarget);
      message.setRangeText(`{${button.dataset.insertToken}}`, message.selectionStart, message.selectionEnd, 'end');
      message.focus(); markDirty(); updatePreview();
    });
  }
  refreshLeaderboard.addEventListener('click', () => leaderboard());
  previousPage.addEventListener('click', () => leaderboard(leaderboardPage - 1));
  nextPage.addEventListener('click', () => leaderboard(leaderboardPage + 1));
  discardButton.addEventListener('click', () => {
    if (saving) return;
    populate(structuredClone(current));
    notify(tr('discarded'));
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || !dirty) return;
    const invalid = [...form.elements].find(input => input.willValidate && !input.validity.valid);
    if (invalid) {
      const panel = invalid.closest('.tab-panel'); selectTab(tabs.find(tab => `panel-${tab.dataset.tab}` === panel.id));
      invalid.reportValidity(); return;
    }
    const settings = structuredClone(current);
    for (const input of form.elements) {
      if (!input.name) continue;
      let value;
      if (input.type === 'checkbox') value = input.checked;
      else if (input.multiple) value = [...input.selectedOptions].map(o => o.value);
      else if (input.type === 'number') value = Number(input.value);
      else if (commaListFields.has(input.name)) value = input.value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
      else if (stringEmptyFields.has(input.name)) value = input.value.trim();
      else value = input.value || null;
      setPath(settings, input.name, value);
    }
    settings.roleRewards = [...document.querySelectorAll('.role-row')].map(row => ({
      level: Number(row.querySelector('[data-reward-level]').value), roleId: row.querySelector('[data-reward-role]').value,
    }));
    settings.gameRoles.roles = [...document.querySelectorAll('.game-role-row')].map(row => ({
      label: row.querySelector('[data-game-label]').value, roleId: row.querySelector('[data-game-role]').value,
    }));
    const submittedSnapshot = formSnapshot();
    saving = true; saveError = ''; renderSaveState();
    try {
      const saved = (await request('/settings', { method: 'POST', body: JSON.stringify({ settings, revision: current.revision }) })).settings;
      if (formSnapshot() === submittedSnapshot) populate(saved);
      else { current = saved; savedSnapshot = submittedSnapshot; markDirty(); }
      notify(tr('savedConfig'));
    }
    catch (error) { saveError = tr('saveFailed'); notify(error.message, true); }
    finally { saving = false; renderSaveState(); }
  });
  document.querySelector('#reset-settings').addEventListener('click', async () => {
    if (!confirm(tr('confirmReset'))) return;
    const button = document.querySelector('#reset-settings'); button.disabled = true;
    try { populate((await request('/reset', { method: 'POST', body: JSON.stringify({ confirm: true, revision: current.revision }) })).settings); notify(tr('resetDone')); }
    catch (error) { notify(error.message, true); }
    finally { button.disabled = false; }
  });

  // === Test Welcome / Goodbye ===
  for (const button of document.querySelectorAll('[data-test-message]')) {
    button.addEventListener('click', async () => {
      if (dirty) return notify(tr('saveBeforeTest'), true);
      const type = button.dataset.testMessage;
      const out = document.querySelector(`[data-test-status="${type}"]`);
      button.disabled = true; out.textContent = tr('sendingTest');
      try {
        const { url } = await request('/welcome/test', { method: 'POST', body: JSON.stringify({ type }) });
        const link = document.createElement('a'); link.href = url; link.textContent = tr('testSent'); link.target = '_blank'; link.rel = 'noopener noreferrer';
        out.replaceChildren(link);
      } catch (error) { out.textContent = error.message; notify(error.message, true); }
      finally { button.disabled = false; }
    });
  }

  // === Reaction Roles ===
  let rrPanels = [];
  const rrId = document.querySelector('#rr-id');
  const rrName = document.querySelector('#rr-name');
  const rrMode = document.querySelector('#rr-mode');
  const rrTitle = document.querySelector('#rr-title');
  const rrColor = document.querySelector('#rr-color');
  const rrDesc = document.querySelector('#rr-description');
  const rrFieldTitle = document.querySelector('#rr-field-title');
  const rrShowCounts = document.querySelector('#rr-show-counts');
  const rrChannel = document.querySelector('#rr-channel');
  const rrMessageId = document.querySelector('#rr-message-id');
  const rrItemsBox = document.querySelector('#rr-items');
  const rrStatus = document.querySelector('#rr-status');
  const rrDeleteBtn = document.querySelector('#rr-delete');

  function addRrItemRow(item = { emoji: '', roleId: '', label: '' }) {
    const row = document.createElement('div'); row.className = 'rr-item-row';
    const emojiWrap = document.createElement('label'); emojiWrap.textContent = tr('emojiLabel');
    const emojiInput = document.createElement('input'); emojiInput.type = 'text'; emojiInput.dataset.rrEmoji = ''; emojiInput.placeholder = '🎮 / <:name:id>'; emojiInput.value = item.emoji || '';
    emojiWrap.append(emojiInput);
    if (guildEmojis.length) {
      const picker = document.createElement('select'); picker.className = 'emoji-quick-pick'; picker.setAttribute('aria-label', tr('pickServerEmoji'));
      picker.append(option('', tr('pickServerEmoji')));
      for (const e of guildEmojis) picker.append(option(e.mention, `${e.name} (${e.id.slice(-4)})`));
      if (item.emoji && guildEmojis.some(e => e.mention === item.emoji || e.id === item.emojiKey)) {
        const match = guildEmojis.find(e => e.mention === item.emoji || e.id === item.emojiKey);
        if (match) picker.value = match.mention;
      }
      picker.addEventListener('change', () => { if (picker.value) emojiInput.value = picker.value; });
      emojiWrap.append(picker);
    }
    const roleWrap = document.createElement('label'); roleWrap.textContent = tr('roleLabel');
    const roleSelect = document.createElement('select'); roleSelect.dataset.rrRole = ''; roleSelect.append(option('', tr('chooseRole')));
    for (const r of joinRoleOptions) roleSelect.append(option(r.id, r.name));
    if (item.roleId && !joinRoleOptions.some(r => r.id === item.roleId)) roleSelect.append(option(item.roleId, `${item.roleId} (${tr('checkPerms')})`));
    roleSelect.value = item.roleId || '';
    roleWrap.append(roleSelect);
    const labelWrap = document.createElement('label'); labelWrap.textContent = tr('optionalNote');
    const labelInput = document.createElement('input'); labelInput.type = 'text'; labelInput.dataset.rrLabel = ''; labelInput.maxLength = 80; labelInput.value = item.label || ''; labelInput.placeholder = tr('notePlaceholder');
    labelWrap.append(labelInput);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-role'; remove.textContent = tr('remove');
    remove.addEventListener('click', () => row.remove());
    row.append(emojiWrap, roleWrap, labelWrap, remove);
    rrItemsBox.append(row);
  }

  function fillRrEditor(panel = null) {
    rrId.value = panel?._id || '';
    rrName.value = panel?.name || '';
    rrMode.value = panel?.mode || 'multiple';
    rrTitle.value = panel?.title || '';
    rrColor.value = panel?.color || '#0099ff';
    rrDesc.value = panel?.description || '';
    rrFieldTitle.value = panel?.fieldTitle || 'React to this message to assign yourself roles';
    rrShowCounts.checked = panel ? panel.showCounts !== false : true;
    rrChannel.value = panel?.channelId || '';
    rrMessageId.value = panel?.messageId || '';
    rrItemsBox.replaceChildren();
    if (panel?.items?.length) panel.items.forEach(addRrItemRow);
    else addRrItemRow();
    rrDeleteBtn.hidden = !panel?._id;
    rrStatus.textContent = panel?.messageId ? tr('linkedMsg', { id: panel.messageId }) : '';
  }

  function renderRrList() {
    const list = document.querySelector('#rr-list');
    list.replaceChildren();
    if (!rrPanels.length) {
      list.textContent = tr('noRrPanels');
      return;
    }
    for (const panel of rrPanels) {
      const btn = document.createElement('button'); btn.type = 'button';
      btn.className = `standalone-card${rrId.value === panel._id ? ' active' : ''}`;
      const strong = document.createElement('strong'); strong.textContent = panel.name;
      const meta = document.createElement('small'); meta.className = 'muted';
      meta.textContent = tr('rrMeta', { count: panel.items.length, state: panel.messageId ? tr('published') : tr('unpublished') });
      btn.append(strong, meta);
      btn.addEventListener('click', () => { fillRrEditor(panel); renderRrList(); });
      list.append(btn);
    }
  }

  async function loadReactionRoles() {
    const list = document.querySelector('#rr-list'); list.textContent = tr('loading');
    try {
      const data = await request('/reaction-roles');
      rrPanels = data.panels || [];
      const active = rrPanels.find(p => p._id === rrId.value) || rrPanels[0] || null;
      fillRrEditor(active);
      renderRrList();
    } catch (error) { list.textContent = error.message; }
  }

  function collectRrPanel() {
    return {
      name: rrName.value.trim(),
      mode: rrMode.value,
      title: rrTitle.value.trim(),
      color: rrColor.value.trim() || '#0099ff',
      description: rrDesc.value.trim(),
      fieldTitle: rrFieldTitle.value.trim(),
      showCounts: rrShowCounts.checked,
      channelId: rrChannel.value || null,
      messageId: rrMessageId.value.trim() || null,
      items: [...rrItemsBox.querySelectorAll('.rr-item-row')].map(row => ({
        emoji: row.querySelector('[data-rr-emoji]').value.trim(),
        roleId: row.querySelector('[data-rr-role]').value,
        label: row.querySelector('[data-rr-label]').value.trim(),
      })).filter(i => i.emoji || i.roleId),
    };
  }

  document.querySelector('#rr-new').addEventListener('click', () => { fillRrEditor(null); renderRrList(); });
  document.querySelector('#rr-add-item').addEventListener('click', () => {
    if (rrItemsBox.querySelectorAll('.rr-item-row').length >= 20) return notify(tr('maxRrItems'), true);
    addRrItemRow();
  });
  document.querySelector('#rr-save').addEventListener('click', async () => {
    const btn = document.querySelector('#rr-save'); btn.disabled = true; rrStatus.textContent = tr('savingRr');
    try {
      const { panel } = await request('/reaction-roles', { method: 'POST', body: JSON.stringify({ panelId: rrId.value || null, panel: collectRrPanel() }) });
      const idx = rrPanels.findIndex(p => p._id === panel._id);
      if (idx >= 0) rrPanels[idx] = panel; else rrPanels.push(panel);
      fillRrEditor(panel); renderRrList();
      rrStatus.textContent = tr('savedRr'); notify(tr('savedRr'));
    } catch (error) { rrStatus.textContent = error.message; notify(error.message, true); }
    finally { btn.disabled = false; }
  });
  document.querySelector('#rr-publish').addEventListener('click', async () => {
    const btn = document.querySelector('#rr-publish'); btn.disabled = true; rrStatus.textContent = tr('publishingRr');
    try {
      const saved = (await request('/reaction-roles', { method: 'POST', body: JSON.stringify({ panelId: rrId.value || null, panel: collectRrPanel() }) })).panel;
      const { panel, url } = await request(`/reaction-roles/${saved._id}/publish`, { method: 'POST', body: JSON.stringify({ channelId: rrChannel.value || saved.channelId }) });
      const idx = rrPanels.findIndex(p => p._id === panel._id);
      if (idx >= 0) rrPanels[idx] = panel; else rrPanels.push(panel);
      fillRrEditor(panel); renderRrList();
      const link = document.createElement('a'); link.href = url; link.textContent = tr('publishedRrLink'); link.target = '_blank'; link.rel = 'noopener noreferrer';
      rrStatus.replaceChildren(link); notify(tr('publishedRrToast'));
    } catch (error) { rrStatus.textContent = error.message; notify(error.message, true); }
    finally { btn.disabled = false; }
  });
  rrDeleteBtn.addEventListener('click', async () => {
    if (!rrId.value || !confirm(tr('confirmDeleteRr'))) return;
    rrDeleteBtn.disabled = true;
    try {
      await request(`/reaction-roles/${rrId.value}`, { method: 'DELETE' });
      rrPanels = rrPanels.filter(p => p._id !== rrId.value);
      fillRrEditor(rrPanels[0] || null); renderRrList();
      notify(tr('deletedRr'));
    } catch (error) { notify(error.message, true); }
    finally { rrDeleteBtn.disabled = false; }
  });

  // === Custom Messages / Embed Builder ===
  let cmTemplates = [];
  const cmId = document.querySelector('#cm-id');
  const cmName = document.querySelector('#cm-name');
  const cmColor = document.querySelector('#cm-color');
  const cmContent = document.querySelector('#cm-content');
  const cmUseEmbed = document.querySelector('#cm-use-embed');
  const cmTitle = document.querySelector('#cm-title');
  const cmDesc = document.querySelector('#cm-description');
  const cmImage = document.querySelector('#cm-image');
  const cmThumb = document.querySelector('#cm-thumb');
  const cmFooter = document.querySelector('#cm-footer');
  const cmFieldsBox = document.querySelector('#cm-fields');
  const cmChannel = document.querySelector('#cm-channel');
  const cmEditMsgId = document.querySelector('#cm-edit-msg-id');
  const cmStatus = document.querySelector('#cm-status');
  const cmDeleteBtn = document.querySelector('#cm-delete');

  function updateCmPreview() {
    const color = /^#[0-9a-f]{6}$/i.test(cmColor.value.trim()) ? cmColor.value.trim() : '#b31e1e';
    document.querySelector('#cm-preview-bar').style.background = cmUseEmbed.checked ? color : 'transparent';
    document.querySelector('#cm-preview-content').textContent = cmContent.value.trim();
    document.querySelector('#cm-preview-title').textContent = cmUseEmbed.checked ? (cmTitle.value.trim() || tr('previewTitle')) : '';
    document.querySelector('#cm-preview-desc').textContent = cmUseEmbed.checked ? (cmDesc.value.trim() || tr('previewDesc')) : '';
    document.querySelector('#cm-preview-footer').textContent = cmUseEmbed.checked ? cmFooter.value.trim() : '';
    const previewFields = document.querySelector('#cm-preview-fields');
    previewFields.replaceChildren();
    if (cmUseEmbed.checked) {
      for (const row of cmFieldsBox.querySelectorAll('.cm-field-row')) {
        const fName = row.querySelector('[data-cm-fname]').value.trim();
        const fVal = row.querySelector('[data-cm-fval]').value.trim();
        if (!fName && !fVal) continue;
        const box = document.createElement('div'); box.className = 'embed-live-field';
        const s = document.createElement('strong'); s.textContent = fName;
        const p = document.createElement('p'); p.textContent = fVal;
        box.append(s, p); previewFields.append(box);
      }
    }
  }

  function addCmFieldRow(f = { name: '', value: '', inline: false }) {
    const row = document.createElement('div'); row.className = 'cm-field-row';
    const nLabel = document.createElement('label'); nLabel.textContent = tr('fieldTitle');
    const nInput = document.createElement('input'); nInput.type = 'text'; nInput.maxLength = 256; nInput.dataset.cmFname = ''; nInput.value = f.name || '';
    nLabel.append(nInput);
    const vLabel = document.createElement('label'); vLabel.textContent = tr('fieldValue');
    const vInput = document.createElement('input'); vInput.type = 'text'; vInput.maxLength = 1024; vInput.dataset.cmFval = ''; vInput.value = f.value || '';
    vLabel.append(vInput);
    const inLabel = document.createElement('label'); inLabel.className = 'checkbox-row';
    const inCheck = document.createElement('input'); inCheck.type = 'checkbox'; inCheck.dataset.cmFinline = ''; inCheck.checked = Boolean(f.inline);
    inLabel.append(inCheck, document.createTextNode(tr('inlineLabel')));
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-role'; remove.textContent = tr('remove');
    remove.addEventListener('click', () => { row.remove(); updateCmPreview(); });
    row.addEventListener('input', updateCmPreview);
    row.append(nLabel, vLabel, inLabel, remove);
    cmFieldsBox.append(row);
  }

  function fillCmEditor(tpl = null) {
    cmId.value = tpl?._id || '';
    cmName.value = tpl?.name || '';
    cmContent.value = tpl?.content || '';
    cmUseEmbed.checked = tpl ? tpl.useEmbed !== false : true;
    cmTitle.value = tpl?.embed?.title || '';
    cmDesc.value = tpl?.embed?.description || '';
    cmColor.value = tpl?.embed?.color || '#b31e1e';
    cmImage.value = tpl?.embed?.imageUrl || '';
    cmThumb.value = tpl?.embed?.thumbnailUrl || '';
    cmFooter.value = tpl?.embed?.footerText || '';
    cmChannel.value = tpl?.lastChannelId || '';
    cmEditMsgId.value = tpl?.lastMessageId || '';
    cmFieldsBox.replaceChildren();
    (tpl?.embed?.fields || []).forEach(addCmFieldRow);
    cmDeleteBtn.hidden = !tpl?._id;
    cmStatus.textContent = tpl?.lastMessageId ? tr('lastSentMsg', { id: tpl.lastMessageId }) : '';
    updateCmPreview();
  }

  function renderCmList() {
    const list = document.querySelector('#cm-list'); list.replaceChildren();
    if (!cmTemplates.length) { list.textContent = tr('noTemplates'); return; }
    for (const tpl of cmTemplates) {
      const btn = document.createElement('button'); btn.type = 'button';
      btn.className = `standalone-card${cmId.value === tpl._id ? ' active' : ''}`;
      const strong = document.createElement('strong'); strong.textContent = tpl.name;
      const meta = document.createElement('small'); meta.className = 'muted';
      meta.textContent = tpl.lastMessageId ? tr('sentBefore') : tr('draft');
      btn.append(strong, meta);
      btn.addEventListener('click', () => { fillCmEditor(tpl); renderCmList(); });
      list.append(btn);
    }
  }

  async function loadCustomMessages() {
    const list = document.querySelector('#cm-list'); list.textContent = tr('loading');
    try {
      const data = await request('/custom-messages');
      cmTemplates = data.messages || [];
      const active = cmTemplates.find(m => m._id === cmId.value) || cmTemplates[0] || null;
      fillCmEditor(active); renderCmList();
    } catch (error) { list.textContent = error.message; }
  }

  function collectCmTemplate() {
    return {
      name: cmName.value.trim(),
      content: cmContent.value.trim(),
      useEmbed: cmUseEmbed.checked,
      embed: {
        title: cmTitle.value.trim(),
        description: cmDesc.value.trim(),
        color: cmColor.value.trim() || '#b31e1e',
        imageUrl: cmImage.value.trim(),
        thumbnailUrl: cmThumb.value.trim(),
        footerText: cmFooter.value.trim(),
        fields: [...cmFieldsBox.querySelectorAll('.cm-field-row')].map(row => ({
          name: row.querySelector('[data-cm-fname]').value.trim(),
          value: row.querySelector('[data-cm-fval]').value.trim(),
          inline: row.querySelector('[data-cm-finline]').checked,
        })).filter(f => f.name || f.value),
      },
    };
  }

  for (const el of [cmColor, cmContent, cmUseEmbed, cmTitle, cmDesc, cmFooter]) el.addEventListener('input', updateCmPreview);
  cmUseEmbed.addEventListener('change', updateCmPreview);
  document.querySelector('#cm-new').addEventListener('click', () => { fillCmEditor(null); renderCmList(); });
  document.querySelector('#cm-add-field').addEventListener('click', () => {
    if (cmFieldsBox.querySelectorAll('.cm-field-row').length >= 10) return notify(tr('maxFields'), true);
    addCmFieldRow();
  });
  document.querySelector('#cm-save').addEventListener('click', async () => {
    const btn = document.querySelector('#cm-save'); btn.disabled = true; cmStatus.textContent = tr('savingTpl');
    try {
      const { template } = await request('/custom-messages', { method: 'POST', body: JSON.stringify({ templateId: cmId.value || null, template: collectCmTemplate() }) });
      const idx = cmTemplates.findIndex(m => m._id === template._id);
      if (idx >= 0) cmTemplates[idx] = template; else cmTemplates.unshift(template);
      fillCmEditor(template); renderCmList();
      cmStatus.textContent = tr('savedTpl'); notify(tr('savedTpl'));
    } catch (error) { cmStatus.textContent = error.message; notify(error.message, true); }
    finally { btn.disabled = false; }
  });
  document.querySelector('#cm-send').addEventListener('click', async () => {
    const btn = document.querySelector('#cm-send'); btn.disabled = true; cmStatus.textContent = tr('sendingTpl');
    try {
      const saved = (await request('/custom-messages', { method: 'POST', body: JSON.stringify({ templateId: cmId.value || null, template: collectCmTemplate() }) })).template;
      const { template, url } = await request(`/custom-messages/${saved._id}/send`, {
        method: 'POST',
        body: JSON.stringify({ channelId: cmChannel.value, messageId: cmEditMsgId.value.trim() || null }),
      });
      const idx = cmTemplates.findIndex(m => m._id === template._id);
      if (idx >= 0) cmTemplates[idx] = template; else cmTemplates.unshift(template);
      fillCmEditor(template); renderCmList();
      const link = document.createElement('a'); link.href = url; link.textContent = tr('sentTplLink'); link.target = '_blank'; link.rel = 'noopener noreferrer';
      cmStatus.replaceChildren(link); notify(tr('sentTplToast'));
    } catch (error) { cmStatus.textContent = error.message; notify(error.message, true); }
    finally { btn.disabled = false; }
  });
  cmDeleteBtn.addEventListener('click', async () => {
    if (!cmId.value || !confirm(tr('confirmDeleteTpl'))) return;
    cmDeleteBtn.disabled = true;
    try {
      await request(`/custom-messages/${cmId.value}`, { method: 'DELETE' });
      cmTemplates = cmTemplates.filter(m => m._id !== cmId.value);
      fillCmEditor(cmTemplates[0] || null); renderCmList();
      notify(tr('deletedTpl'));
    } catch (error) { notify(error.message, true); }
    finally { cmDeleteBtn.disabled = false; }
  });

  // === Mod Cases ===
  async function loadModCases() {
    const container = document.querySelector('#mod-cases-list');
    container.textContent = tr('loadingCases');
    try {
      const { cases } = await request('/mod-cases');
      container.replaceChildren();
      if (!cases.length) { container.textContent = tr('noCases'); return; }
      const table = document.createElement('table');
      const head = document.createElement('thead'); const hr = document.createElement('tr');
      for (const h of dict.caseHeaders) { const th = document.createElement('th'); th.textContent = h; hr.append(th); }
      head.append(hr); const body = document.createElement('tbody');
      for (const c of cases) {
        const trRow = document.createElement('tr');
        const vals = [`#${c.caseNumber}`, c.action, c.targetTag || c.targetId, c.reason, new Date(c.createdAt).toLocaleString(locale)];
        for (const v of vals) { const td = document.createElement('td'); td.textContent = v; trRow.append(td); }
        body.append(trRow);
      }
      table.append(head, body); container.append(table);
    } catch (error) { container.textContent = error.message; }
  }
  document.querySelector('#refresh-mod-cases').addEventListener('click', () => loadModCases());

  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  request('/settings').then(({ settings, channels, roles: availableRoles, excludedRoleOptions, gameRoleOptions: availableGames, joinRoleOptions: availableJoinRoles, emojis }) => {
    roles = availableRoles;
    gameRoleOptions = availableGames || [];
    joinRoleOptions = availableJoinRoles || availableRoles || [];
    guildEmojis = emojis || [];
    for (const select of document.querySelectorAll('[data-channel]')) {
      for (const channel of channels.filter(ch => select.dataset.channel === 'all' || [0, 5].includes(ch.type))) select.append(option(channel.id, `# ${channel.name}`));
      if (select.name) {
        const selected = getPath(settings, select.name);
        if (!select.multiple && selected && ![...select.options].some(o => o.value === selected)) select.append(option(selected, `${selected} (${tr('unavailable')})`));
      }
    }
    // Role loại trừ bao gồm cả role không thể gán làm thưởng.
    for (const role of excludedRoleOptions) {
      field('excludedRoles').append(option(role.id, role.name));
      field('autoMod.ignoredRoles').append(option(role.id, role.name));
    }
    for (const id of settings.excludedRoles || []) if (![...field('excludedRoles').options].some(o => o.value === id)) field('excludedRoles').append(option(id, id));
    for (const id of settings.autoMod?.ignoredRoles || []) if (![...field('autoMod.ignoredRoles').options].some(o => o.value === id)) field('autoMod.ignoredRoles').append(option(id, id));
    for (const role of joinRoleOptions) field('joinRoles').append(option(role.id, role.name));
    for (const id of settings.joinRoles || []) if (![...field('joinRoles').options].some(o => o.value === id)) field('joinRoles').append(option(id, `${id} (${tr('checkPerms')})`));
    populate(settings);
    document.querySelector('#load-status').hidden = true; document.querySelector('#settings-ui').hidden = false;
  }).catch(error => { const element = document.querySelector('#load-status'); element.textContent = error.message; element.className = 'error-text'; });
})();
