import { DEFAULT_SERVER, buildTarget } from './target.js';

const MENU_ID = 'send-to-download-commander';

const flagError = async (message) => {
  await browser.action.setBadgeText({ text: '!' });
  await browser.action.setTitle({ title: message });
  setTimeout(() => {
    browser.action.setBadgeText({ text: '' });
    browser.action.setTitle({ title: null });
  }, 4000);
};

const send = async (link, tab) => {
  const { server = DEFAULT_SERVER } = await browser.storage.local.get('server');
  const url = buildTarget(server, link ?? '');
  if (!url) return flagError('Only web pages and links (http or https) can be sent.');
  await browser.tabs.create({ url, ...(tab ? { index: tab.index + 1 } : {}) });
};

browser.runtime.onInstalled.addListener(async () => {
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({
    id: MENU_ID,
    title: 'Send to Download Commander',
    contexts: ['page', 'link', 'video', 'audio'],
  });
});

// A link sends the link; anything else (including a video player) sends the page, which yt-dlp reads best.
browser.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) send(info.linkUrl ?? info.pageUrl, tab);
});

browser.action.onClicked.addListener((tab) => send(tab.url, tab));
