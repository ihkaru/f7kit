import fs from 'node:fs';
import path from 'node:path';
import type { AnnotationRecord } from './types.ts';

const ANNOTATIONS_DIR = '.f7kit';
const ANNOTATIONS_FILE = 'annotations.json';

function getAnnotationsPath(cwd: string): string {
  return path.join(path.resolve(cwd), ANNOTATIONS_DIR, ANNOTATIONS_FILE);
}

export function loadAnnotations(cwd: string): AnnotationRecord[] {
  const filePath = getAnnotationsPath(cwd);
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AnnotationRecord[]) : [];
  } catch {
    return [];
  }
}

export function getAnnotationsForSlug(cwd: string, slug: string): AnnotationRecord[] {
  return loadAnnotations(cwd).filter((a) => a.slug === slug);
}

export function upsertAnnotation(cwd: string, slug: string, note: string): AnnotationRecord {
  const filePath = getAnnotationsPath(cwd);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const existing = loadAnnotations(cwd);
  const now = new Date().toISOString();
  const idx = existing.findIndex((a) => a.slug === slug);
  const record: AnnotationRecord = {
    slug,
    note,
    created_at: idx >= 0 ? existing[idx].created_at : now,
    updated_at: now,
  };
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.push(record);
  }
  fs.writeFileSync(filePath, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  return record;
}

export function removeAnnotation(cwd: string, slug: string): boolean {
  const filePath = getAnnotationsPath(cwd);
  if (!fs.existsSync(filePath)) return false;
  const existing = loadAnnotations(cwd);
  const next = existing.filter((a) => a.slug !== slug);
  if (next.length === existing.length) return false;
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return true;
}
