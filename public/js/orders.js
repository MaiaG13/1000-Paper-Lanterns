// Order dashboards and the order page: filtering without a reload, and AJAX status updates.
// The server repeats every check below; these only give quicker, clearer feedback.
const token = document.querySelector('meta[name="csrf-token"]').content;

// ------------------------------------------------------------------
// Dashboard filters
// ------------------------------------------------------------------
const filters = document.querySelector('#order-filters');
if (filters) {
  const results = document.querySelector('#order-results');
  const error = document.querySelector('#orders-error');
  let pending;
  let timer;

  async function update() {
    clearTimeout(timer);
    pending?.abort();
    error.textContent = '';
    const url = new URL(filters.action);
    for (const [key, value] of new FormData(filters)) {
      if (value.trim()) url.searchParams.set(key, value.trim());
    }
    pending = new AbortController();
    const { signal } = pending;
    results.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, { signal, headers: { 'X-Orders-Results': '1' } });
      if (!response.ok) throw new Error('Order list request failed');
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (signal.aborted) return;
      results.replaceChildren(...page.body.childNodes);
      history.replaceState(null, '', url);
    } catch {
      if (!signal.aborted) error.textContent = 'Could not update the order list. Check the filters and try again.';
    } finally {
      if (!signal.aborted) results.removeAttribute('aria-busy');
    }
  }

  filters.addEventListener('submit', event => {
    event.preventDefault();
    update();
  });
  filters.addEventListener('input', event => {
    clearTimeout(timer);
    if (!event.isComposing) timer = setTimeout(update, event.target.tagName === 'SELECT' ? 0 : 400);
  });
  document.querySelector('#clear-filters').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    for (const field of filters.querySelectorAll('input')) field.value = '';
    filters.elements.status.value = filters.dataset.defaultStatus;
    filters.elements.sort.value = 'newest';
    update();
  });
}

// ------------------------------------------------------------------
// Status actions on the order page
// ------------------------------------------------------------------
const workflow = document.querySelector('#workflow');
const TRACKING = /^[A-Z0-9][A-Z0-9 -]{3,38}[A-Z0-9]$/;

// Today in the shop's time zone, as YYYY-MM-DD (the same rule the server uses).
const shopToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

/** Returns [message, field] for the first problem in a workflow form, or null. */
function problem(form) {
  const status = form.elements.status?.value;
  const field = name => form.elements.namedItem(name);
  const date = field('estimatedCompletion');
  if (date) {
    if (date.required && !date.value) return ['Enter an estimated completion date.', date];
    if (date.value && date.value < shopToday()) return ['The estimated completion date can’t be in the past.', date];
  }
  const carrier = field('carrier');
  if (carrier && !carrier.value.trim()) return ['Enter the shipping carrier.', carrier];
  const tracking = field('trackingNumber');
  if (tracking && !TRACKING.test(tracking.value.trim().toUpperCase()))
    return ['Tracking numbers use 5 to 40 letters, digits, spaces or dashes.', tracking];
  const note = field('note');
  if (note?.required && !note.value.trim()) {
    return [status === 'Rejected' ? 'Give the customer a reason for rejecting the order.'
      : 'Give the customer a reason for cancelling the order.', note];
  }
  return null;
}

// Messages become read-only when an order closes; match the thread without a reload.
function closeThread() {
  const messages = document.querySelector('#messages');
  if (!messages) return;
  const form = messages.querySelector('form');
  if (form) form.hidden = true;
  const closed = messages.querySelector('#thread-closed');
  if (closed) closed.hidden = false;
}

if (workflow) {
  const live = document.querySelector('#workflow-live');

  workflow.addEventListener('input', event => event.target.removeAttribute('aria-invalid'));

  workflow.addEventListener('submit', async event => {
    const form = event.target.closest('form[data-workflow]');
    if (!form) return;
    event.preventDefault();
    const alertBox = workflow.querySelector('#workflow-error');
    const button = form.querySelector('button');
    if (button.disabled) return;
    const found = problem(form);
    if (found) {
      const [message, field] = found;
      alertBox.textContent = message;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      return;
    }
    alertBox.textContent = '';
    button.disabled = true;
    live.textContent = 'Saving…';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-CSRF-Token': token },
        body: new URLSearchParams(new FormData(form))
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.html) {
        live.textContent = '';
        alertBox.textContent = data.error || 'Could not update the order. Reload the page and try again.';
        alertBox.focus();
        button.disabled = false;
        return;
      }
      const page = new DOMParser().parseFromString(data.html, 'text/html');
      workflow.replaceChildren(...page.body.childNodes);
      live.textContent = data.message || 'Order updated.';
      if (data.closed) closeThread();
      workflow.querySelector('#status-heading')?.focus();
    } catch {
      live.textContent = '';
      alertBox.textContent = 'Could not reach the server. Check your connection and try again.';
      alertBox.focus();
      button.disabled = false;
    }
  });
}
