// R6: load / save the action control matrix (collection "appsettings", key "permissions").
import { AppSetting } from '../models/index.js';
import { setMatrix, getMatrix } from './permissions.js';

export async function loadPermissions() {
  const doc = await AppSetting.findOne({ key: 'permissions' }).lean();
  return setMatrix(doc?.value || null);
}

export async function savePermissions(value, userId) {
  const m = setMatrix(value);
  await AppSetting.updateOne({ key: 'permissions' }, { $set: { value: m, updatedBy: userId } }, { upsert: true });
  return getMatrix();
}
