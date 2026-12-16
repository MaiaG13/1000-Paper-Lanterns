import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { InputError } from '../helpers.js';

const png = Buffer.from('89504e470d0a1a0a', 'hex');
const jpeg = Buffer.from('ffd8ff', 'hex');

export async function readPhotoForm(req) {
  if (!Buffer.isBuffer(req.body)) return { input: req.body ?? {}, files: [] };
  let form;
  try {
    const response = new Response(req.body, { headers: { 'Content-Type': req.get('Content-Type') } });
    form = await response.formData();
  } catch {
    throw new InputError('Could not read the form.');
  }
  const files = form.getAll('photos');
  if (files.length > 4) throw new InputError('Choose up to four photos.');
  form.delete('photos');
  return { input: Object.fromEntries(form), files };
}

export async function discardUploads(paths) {
  const generated = paths.filter(path => /^\/public\/uploads\/(products|reviews)\/[a-f0-9-]{36}\.(jpg|png)$/.test(path));
  await Promise.allSettled(generated.map(path => unlink(path.slice(1))));
}

export async function savePhotos(files, category = 'products') {
  if (!['products', 'reviews'].includes(category)) throw new InputError('Invalid photo category.');
  const directory = 'public/uploads/' + category;
  const paths = [];
  try {
    for (const file of files) {
      if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024)
        throw new InputError('Each photo must be between 1 byte and 3 MB.');
      const bytes = Buffer.from(await file.arrayBuffer());
      let extension;
      if (file.type === 'image/jpeg' && bytes.subarray(0, 3).equals(jpeg) && bytes.readUInt16BE(bytes.length - 2) === 0xffd9)
        extension = 'jpg';
      else if (file.type === 'image/png' && bytes.subarray(0, 8).equals(png) && bytes.subarray(-8, -4).toString() === 'IEND')
        extension = 'png';
      else throw new InputError('Use a JPEG or PNG photo.');
      await mkdir(directory, { recursive: true });
      const path = directory + '/' + randomUUID() + '.' + extension;
      await writeFile(path, bytes, { flag: 'wx' });
      paths.push('/' + path);
    }
    return paths;
  } catch (error) {
    await discardUploads(paths);
    throw error;
  }
}
