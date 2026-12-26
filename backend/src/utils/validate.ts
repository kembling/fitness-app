/**
 * validate.ts – tiny, dependency-free input validation.
 *
 * Never trust data coming from the browser. Every route reads its body
 * through these helpers, which either return a clean, correctly-typed
 * value or throw HttpError(400) with a human-readable message.
 *
 * Example:
 *   const name = str(req.body, 'name', { min: 2, max: 80 });
 *   const sets = int(req.body, 'sets', { min: 1, max: 20 });
 */
import { HttpError } from './httpError.js';

type Body = Record<string, unknown> | undefined;

export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const CATEGORIES = ['chest', 'back', 'legs', 'arms', 'shoulders', 'abs', 'cardio'] as const;
export const GOALS = ['lose_weight', 'build_muscle', 'get_stronger', 'improve_endurance', 'general_fitness'] as const;

const fail = (field: string, message: string): never => {
  throw new HttpError(400, message, { [field]: message });
};

/** Human-friendly field name: "duration_minutes" -> "Duration minutes". */
const label = (field: string) => {
  const s = field.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Required (or optional) trimmed string with length limits. */
export function str(body: Body, field: string, opts: { min?: number; max?: number; optional?: false }): string;
export function str(body: Body, field: string, opts: { min?: number; max?: number; optional: true }): string | null;
export function str(body: Body, field: string, opts: { min?: number; max?: number; optional?: boolean } = {}) {
  const raw = body?.[field];
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    if (opts.optional) return null;
    return fail(field, `${label(field)} is required`);
  }
  if (typeof raw !== 'string') return fail(field, `${label(field)} must be text`);
  const value = raw.trim();
  if (opts.min !== undefined && value.length < opts.min) fail(field, `${label(field)} must be at least ${opts.min} characters`);
  if (opts.max !== undefined && value.length > opts.max) fail(field, `${label(field)} must be at most ${opts.max} characters`);
  return value;
}

/** Number (integer or decimal) inside a range. Accepts numeric strings from forms. */
export function num(body: Body, field: string, opts: { min: number; max: number; optional?: false; integer?: boolean }): number;
export function num(body: Body, field: string, opts: { min: number; max: number; optional: true; integer?: boolean }): number | null;
export function num(body: Body, field: string, opts: { min: number; max: number; optional?: boolean; integer?: boolean }) {
  const raw = body?.[field];
  if (raw === undefined || raw === null || raw === '') {
    if (opts.optional) return null;
    return fail(field, `${label(field)} is required`);
  }
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(value)) return fail(field, `${label(field)} must be a number`);
  if (opts.integer && !Number.isInteger(value)) fail(field, `${label(field)} must be a whole number`);
  if (value < opts.min || value > opts.max) fail(field, `${label(field)} must be between ${opts.min} and ${opts.max}`);
  return value;
}

/** Shortcut for whole numbers. */
export const int = (body: Body, field: string, opts: { min: number; max: number; optional?: boolean }) =>
  opts.optional
    ? num(body, field, { ...opts, optional: true, integer: true })
    : num(body, field, { ...opts, optional: false, integer: true });

/** Value must be one of a fixed list (e.g. difficulty levels). */
export function oneOf<T extends string>(body: Body, field: string, allowed: readonly T[], optional = false): T | null {
  const raw = body?.[field];
  if ((raw === undefined || raw === null || raw === '') && optional) return null;
  if (typeof raw !== 'string' || !allowed.includes(raw as T)) {
    return fail(field, `${label(field)} must be one of: ${allowed.join(', ')}`);
  }
  return raw as T;
}

/** Email: trimmed, lower-cased and shape-checked. */
export function email(body: Body, field = 'email'): string {
  const value = str(body, field, { max: 160 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) fail(field, 'Please enter a valid email address');
  return value;
}

/** Password strength rule: 8+ chars, at least one letter and one number. */
export function password(body: Body, field = 'password'): string {
  const raw = body?.[field];
  if (typeof raw !== 'string' || raw.length === 0) return fail(field, 'Password is required');
  if (raw.length < 8) fail(field, 'Password must be at least 8 characters');
  if (raw.length > 128) fail(field, 'Password is too long');
  if (!/[A-Za-z]/.test(raw) || !/\d/.test(raw)) fail(field, 'Password must contain letters and numbers');
  return raw;
}

/** 'YYYY-MM-DD' date that is a real calendar date and not in the future. */
export function date(body: Body, field: string, optional = false): string | null {
  const raw = body?.[field];
  if ((raw === undefined || raw === null || raw === '') && optional) return null;
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    return fail(field, `${label(field)} must be a valid date (YYYY-MM-DD)`);
  }
  // JavaScript rolls impossible dates over (31 Feb → 3 Mar); reject them instead.
  if (new Date(raw).toISOString().slice(0, 10) !== raw) {
    return fail(field, `${label(field)} is not a real calendar date`);
  }
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (new Date(raw) > tomorrow) fail(field, `${label(field)} cannot be in the future`);
  return raw;
}

/** Parse a route parameter like /plans/:id into a positive integer (or 404). */
export function idParam(value: unknown, what = 'Resource'): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, `${what} not found`);
  return id;
}
