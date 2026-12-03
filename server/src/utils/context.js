// Keeps "who is making this request" available anywhere during the request,
// so the audit log can record the user without passing it through every function.
import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithUser(user, fn) {
  return storage.run({ userId: user?._id ?? null }, fn);
}

export function currentUserId() {
  return storage.getStore()?.userId ?? null;
}
