import { settings } from '../config/database.js';
export const getSettings = () => settings.findOne({});
// TODO Owner updateSettings(input) including validation for unique bulk thresholds.
