const form = document.querySelector('#filters');
const results = document.querySelector('#results');
const error = document.querySelector('#catalog-error');
const { minPrice, maxPrice } = form.elements;
let pending;
let timer;

function cancelUpdate() {
  clearTimeout(timer);
  pending?.abort();
  results.removeAttribute('aria-busy');
  error.textContent = '';
  maxPrice.setCustomValidity('');
}

async function update() {
  cancelUpdate();
  if (minPrice.valueAsNumber > maxPrice.valueAsNumber) {
    maxPrice.setCustomValidity('Minimum price cannot exceed maximum price.');
  }
  if (!form.reportValidity()) return;

  const url = new URL(form.action);
  for (const [key, value] of new FormData(form)) {
    if (value.trim()) url.searchParams.set(key, value.trim());
  }
  pending = new AbortController();
  const { signal } = pending;
  results.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(url, { signal, headers: { 'X-Catalog-Results': '1' } });
    if (!response.ok) throw new Error('Catalog request failed');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (signal.aborted) return;
    results.replaceChildren(...page.body.children);
    history.replaceState(null, '', url);
  } catch {
    if (!signal.aborted) error.textContent = 'Could not update results. Check your filters and try again.';
  } finally {
    if (!signal.aborted) results.removeAttribute('aria-busy');
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  update();
});
form.addEventListener('input', event => {
  cancelUpdate();
  if (!event.isComposing) timer = setTimeout(update, event.target.tagName === 'SELECT' ? 0 : 400);
});
document.querySelector('#clear').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  for (const field of form.querySelectorAll('input, select')) field.value = '';
  update();
});
