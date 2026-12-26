/**
 * Teaches TypeScript that, after the `requireAuth` middleware runs,
 * every Express request carries the id of the logged-in user.
 * (This is called "declaration merging".)
 */
declare global {
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

export {};
