const total = document.querySelector('#unread-total');
const section = document.querySelector('#messages');
const token = document.querySelector('meta[name="csrf-token"]').content;
const headers = { Accept: 'application/json', 'X-CSRF-Token': token };
let countsVersion = 0;

async function refreshCounts() {
  const version = ++countsVersion;
  try {
    const response = await fetch('/orders/unread', { headers });
    if (!response.ok) return;
    const data = await response.json();
    if (version !== countsVersion) return;
    for (const badge of [total, ...document.querySelectorAll('[data-count]')]) {
      const count = badge === total ? data.total : data.counts[badge.dataset.count] ?? 0;
      badge.hidden = !count;
      badge.textContent = count + ' unread';
    }
  } catch {
    // Keep the last known counts until the next refresh.
  }
}

function setupThread() {
  const url = section.dataset.url;
  const thread = section.querySelector('#thread');
  const list = thread.querySelector('ol');
  const form = section.querySelector('form');
  const error = section.querySelector('#thread-error');
  const refresh = section.querySelector('#refresh-thread');
  const visible = new Set();
  let marking = false;
  let pendingRefresh;

  async function markVisible() {
    if (marking || document.hidden || !visible.size) return;
    const batch = [...visible].slice(0, 100);
    marking = true;
    try {
      const response = await fetch(url + '/read', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: batch.map(item => item.dataset.message) })
      });
      if (!response.ok) throw new Error();
      for (const item of batch) {
        visible.delete(item);
        observer.unobserve(item);
        delete item.dataset.unread;
      }
      refreshCounts();
    } catch {
      error.textContent = 'Could not update read status. Refresh to retry.';
      return;
    } finally {
      marking = false;
    }
    if (visible.size) markVisible();
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    markVisible();
  });
  const firstUnread = list.querySelector('[data-unread]');
  thread.scrollTop = firstUnread ? firstUnread.offsetTop : thread.scrollHeight;
  for (const item of list.querySelectorAll('[data-unread]')) observer.observe(item);

  function sync() {
    if (document.hidden) return;
    pendingRefresh ??= loadMessages().finally(() => { pendingRefresh = null; });
    return pendingRefresh;
  }

  async function loadMessages() {
    try {
      const last = list.lastElementChild?.dataset.message;
      const response = await fetch(url + (last ? '?after=' + last : ''));
      if (!response.ok) throw new Error();
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const updates = page.querySelector('ol.message-list');
      if (!updates) throw new Error();
      const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 24;
      for (const item of [...updates.children]) {
        list.append(item);
        if (item.hasAttribute('data-unread')) observer.observe(item);
      }
      section.querySelector('#no-messages').hidden = Boolean(list.children.length);
      if (atEnd) thread.scrollTop = thread.scrollHeight;
      const closed = updates.dataset.closed === 'true';
      section.querySelector('#thread-closed').hidden = !closed;
      if (form) form.hidden = closed;
      error.textContent = '';
      markVisible();
    } catch {
      error.textContent = 'Could not refresh messages. Try again or sign in again.';
    }
  }

  refresh.hidden = false;
  refresh.addEventListener('click', sync);
  if (form) {
    const field = form.elements.text;
    const send = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    field.addEventListener('input', () => {
      field.setCustomValidity(field.value.trim() ? '' : 'Enter a message.');
      status.textContent = '';
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.disabled) return;
      const body = new URLSearchParams(new FormData(form));
      send.disabled = true;
      field.readOnly = true;
      status.textContent = 'Sending…';
      try {
        const response = await fetch(url, { method: 'POST', headers, body });
        const result = await response.json();
        if (!response.ok) {
          status.textContent = result.error;
          if (response.status === 409) await sync();
          return;
        }
        field.value = '';
        status.textContent = 'Sent';
        // A poll that began before the POST may not include the new message.
        await pendingRefresh;
        await sync();
        thread.scrollTop = thread.scrollHeight;
      } catch {
        status.textContent = 'Could not confirm delivery. Refresh before sending again.';
      } finally {
        field.readOnly = false;
        send.disabled = false;
        field.focus();
      }
    });
  }
  return sync;
}

const sync = section && setupThread();
function refreshPage() {
  if (document.hidden) return;
  refreshCounts();
  if (sync) sync();
}
refreshCounts();
setInterval(refreshPage, 15000);
document.addEventListener('visibilitychange', refreshPage);
window.addEventListener('pageshow', event => { if (event.persisted) refreshPage(); });
