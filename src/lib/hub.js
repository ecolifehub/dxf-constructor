// Mindmap daxilində (çərçivədə) açılanda: tətbiq seçicini Mindmap göstərir, biz yalnız loqonun yerini bildiririk.
// Mesajda məxfi məlumat yoxdur; çərçivəyə yalnız öz Mindmap-imiz ala bilər (frame-ancestors, server/auth.mjs).
export const inHub = window.parent !== window;

const post = (event, data) => window.parent.postMessage({ type: 'ecolife-hub', event, ...data }, '*');
const send = (event, rect) => post(event, rect && { x: rect.left, y: rect.bottom });

/** Mindmap öz ehtiyat düyməsini gizlətsin: keçid düyməsi bizdə var. */
export const hubReady = () => { if (inHub) send('ready'); };
export const openHubSwitcher = (e) => send('switch', e.currentTarget.getBoundingClientRect());

/** Linkdəki kitab: /dxf/?book=<id>. Yalnız səhifə açılanda bir dəfə oxunur. */
export const linkedBookId = new URLSearchParams(window.location.search).get('book');

/** Açıq kitab ünvanda göstərilir ki, link göndərilə bilsin: burada və Mindmap-də. */
export const showBookInUrl = (bookId) => {
  const search = bookId ? `?book=${encodeURIComponent(bookId)}` : '';
  if (window.location.search !== search) window.history.replaceState(window.history.state, '', window.location.pathname + search + window.location.hash);
  if (inHub) post('path', { path: `/${search}` });
};
