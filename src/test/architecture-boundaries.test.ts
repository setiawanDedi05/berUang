import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function extractImports(content: string): string[] {
  const imports: string[] = [];
  const staticRe = /(?:import|export)\s+(?:type\s+)?[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g;
  const sideEffectRe = /import\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = staticRe.exec(content)) !== null) {
    if (match[1]) imports.push(match[1]);
  }
  while ((match = sideEffectRe.exec(content)) !== null) {
    if (match[1]) imports.push(match[1]);
  }
  return imports;
}

describe('Feature-based Clean Architecture boundaries', () => {
  const files = walkFiles(SRC_ROOT);

  it('prevents core and shared from importing features', () => {
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replaceAll('\\', '/');
      if (!rel.startsWith('core/') && !rel.startsWith('shared/')) continue;
      const content = fs.readFileSync(file, 'utf8');
      for (const spec of extractImports(content)) {
        if (spec.startsWith('@/features') || spec.includes('/features/')) {
          violations.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('enforces feature public API (no deep imports into features)', () => {
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replaceAll('\\', '/');
      const ownFeatureMatch = /^features\/([^/]+)\//.exec(rel);
      const ownFeature = ownFeatureMatch?.[1] ?? null;
      const content = fs.readFileSync(file, 'utf8');

      for (const spec of extractImports(content)) {
        const aliasMatch = /^@\/features\/([^/]+)\/(.+)$/.exec(spec);
        if (aliasMatch && aliasMatch[1] !== ownFeature) {
          violations.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('enforces Clean Architecture layer dependencies inside features', () => {
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replaceAll('\\', '/');
      const match = /^features\/([^/]+)\/(domain|application|infrastructure|presentation)\//.exec(rel);
      if (!match) continue;
      const layer = match[2];
      const content = fs.readFileSync(file, 'utf8');

      for (const spec of extractImports(content)) {
        if (layer === 'domain') {
          if (
            spec === 'react' ||
            spec.startsWith('react/') ||
            spec === 'next' ||
            spec.startsWith('next/') ||
            spec.startsWith('@supabase/') ||
            spec.startsWith('@tanstack/') ||
            spec.includes('/application') ||
            spec.includes('/infrastructure') ||
            spec.includes('/presentation') ||
            spec.startsWith('@/features')
          ) {
            violations.push(`${rel} (domain) -> ${spec}`);
          }
        } else if (layer === 'application') {
          if (
            spec === 'react' ||
            spec.startsWith('react/') ||
            spec === 'next' ||
            spec.startsWith('next/') ||
            spec.startsWith('@supabase/') ||
            spec.includes('/infrastructure') ||
            spec.includes('/presentation')
          ) {
            violations.push(`${rel} (application) -> ${spec}`);
          }
        } else if (layer === 'infrastructure') {
          if (
            spec === 'react' ||
            spec.startsWith('react/') ||
            spec === 'next' ||
            spec.startsWith('next/') ||
            spec.includes('/presentation')
          ) {
            violations.push(`${rel} (infrastructure) -> ${spec}`);
          }
        } else if (layer === 'presentation') {
          if (spec.includes('/infrastructure')) {
            violations.push(`${rel} (presentation) -> ${spec}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
