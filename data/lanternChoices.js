import { options, products } from '../config/database.js';
import { sizes, styles } from '../helpers.js';

// The original schema calls the selectable style a pattern. Keep the storage key
// so existing order snapshots retain their option IDs, names and original prices.
export function styleChoices(now = new Date()) {
  return styles.map(name => ({
    type: 'pattern', name, description: name, price: 0, allowedSizes: [...sizes],
    isActive: true, createdAt: now
  }));
}

export async function upgradeChoices() {
  for (const choice of styleChoices()) {
    await options.updateOne({ type: choice.type, name: choice.name }, { $setOnInsert: choice }, { upsert: true });
  }
  await options.updateMany({ type: 'pattern', name: { $in: ['Classic Weave', 'Spiral Weave'] } },
    { $set: { isActive: false } });
  // Extend only the original all-size fixtures. Keep owner-defined restrictions.
  await options.updateMany({
    type: { $in: ['lighting', 'color', 'addOn'] },
    name: { $in: ['Battery LEDs', 'Plug-in LEDs', 'Ivory', 'Sea Glass', 'Gold', 'Gift Wrap'] },
    allowedSizes: ['Small', 'Medium', 'Large']
  }, { $addToSet: { allowedSizes: 'Extra Large' } });

  for (const [previous, style, size] of [['Nightlight', 'Hanging', 'Small'], ['Centerpiece', 'Flower', 'Large']]) {
    await products.updateMany({ style: previous, size, name: size + ' ' + previous },
      { $set: { style, name: size + ' ' + style } });
  }
}
