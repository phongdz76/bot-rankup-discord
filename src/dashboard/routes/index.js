import { Router } from 'express';
import { LANG_COOKIE, SUPPORTED_LANGS, safeReturnPath } from '../i18n.js';

export function publicRoutes() {
  const router = Router();
  router.get('/lang/:code', (req, res) => {
    const code = String(req.params.code || '').toLowerCase();
    if (SUPPORTED_LANGS.includes(code)) {
      res.cookie(LANG_COOKIE, code, {
        maxAge: 365 * 24 * 60 * 60 * 1000,
        sameSite: 'lax',
        httpOnly: false,
        path: '/',
      });
    }
    res.redirect(safeReturnPath(req.query.returnTo || req.get('referer')?.replace(/^https?:\/\/[^/]+/, '') || '/'));
  });
  router.get('/', (req, res) => {
    if (res.locals.user) return res.redirect('/servers');
    res.render('landing', { title: res.locals.t('title.landing') });
  });
  router.get('/docs', (req, res) => res.render('docs', { title: res.locals.t('title.docs'), pageStyle: 'guide' }));
  return router;
}
