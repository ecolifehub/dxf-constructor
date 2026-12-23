// Mindmap daxilində (çərçivədə) açılanda: tətbiq seçicini Mindmap göstərir, biz yalnız loqonun yerini bildiririk.
// Mesajda məxfi məlumat yoxdur; çərçivəyə yalnız öz Mindmap-imiz ala bilər (frame-ancestors, server/auth.mjs).
export const inHub = window.parent !== window;

const send = (event, rect) => window.parent.postMessage({ type: 'ecolife-hub', event, ...(rect && { x: rect.left, y: rect.bottom }) }, '*');

/** Mindmap öz ehtiyat düyməsini gizlətsin: keçid düyməsi bizdə var. */
export const hubReady = () => { if (inHub) send('ready'); };
export const openHubSwitcher = (e) => send('switch', e.currentTarget.getBoundingClientRect());
