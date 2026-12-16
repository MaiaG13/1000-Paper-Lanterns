const editor = document.querySelector('.product-editor');
const photos = editor.querySelector('#photos');
const alertBox = editor.querySelector('[role="alert"]');
const button = editor.querySelector('button');
editor.querySelector('#photo-field').hidden = false;

function showError(message) {
  alertBox.textContent = message;
  alertBox.focus();
}

editor.addEventListener('submit', async event => {
  if (!editor.elements.description.value.trim()) {
    event.preventDefault();
    return showError('Enter a description.');
  }
  if (!photos.files.length) return;
  event.preventDefault();
  if (editor.elements.artwork?.checked) return showError('Choose either uploaded photos or the style illustration.');
  if (photos.files.length > 4) return showError('Choose up to four photos.');
  const form = new FormData(editor);
  for (const file of photos.files) {
    if (!['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 3 * 1024 * 1024)
      return showError('Choose JPEG or PNG photos up to 3 MB each.');
    form.append('photos', file);
  }
  button.disabled = true;
  try {
    const response = await fetch(editor.action, {
      method: 'POST', body: form, headers: { 'X-CSRF-Token': form.get('_csrf'), Accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) return showError(data.error);
    location.assign(data.location);
  } catch {
    showError('Could not confirm the save. Check the product list before retrying.');
  } finally {
    button.disabled = false;
  }
});
