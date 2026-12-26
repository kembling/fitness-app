/**
 * store.js – tiny shared state for the app.
 *
 * Holds the logged-in user so every screen can read it, and lets the
 * sidebar/top bar update themselves whenever the profile changes:
 *
 *   store.subscribe(user => …)   // called on every change
 *   store.setUser(newUser)       // after saving the profile
 */
const listeners = new Set();

export const store = {
  user: null,

  setUser(user) {
    this.user = user;
    listeners.forEach((fn) => fn(user));
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn); // call to unsubscribe
  },
};
