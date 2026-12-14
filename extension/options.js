import { DEFAULT_SERVER, normalizeServer } from './target.js';

const input = document.getElementById('server');
const status = document.getElementById('status');

browser.storage.local.get('server').then(({ server = DEFAULT_SERVER }) => {
  input.value = server;
});

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const server = normalizeServer(input.value || DEFAULT_SERVER);
  if (!server) {
    status.textContent = 'Enter an address starting with http:// or https://';
    return;
  }
  await browser.storage.local.set({ server });
  input.value = server;
  status.textContent = 'Saved.';
});
