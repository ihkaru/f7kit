import fs from 'node:fs';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import type {
  AliasEntry,
  ApiRecord,
  ComponentRecord,
  CssVarRecord,
  DemoRecord,
  DocRecord,
  FrameworkId,
  IconRecord,
  Manifest,
  ModuleRecord,
} from './types.ts';
import { expandQueryAliases } from './aliases.ts';

export interface RegistryBundle {
  manifest: Manifest;
  fw: FrameworkId;
  components: ComponentRecord[];
  modules: ModuleRecord[];
  docs: DocRecord[];
  apis: ApiRecord[];
  cssVars: CssVarRecord[];
  demos: DemoRecord[];
  icons: IconRecord[];
  aliases: AliasEntry[];
}

export interface SearchHit {
  kind: string;
  fw: string;
  slug: string;
  title: string;
  snippet: string;
  score: number;
}

export class F7Database {
  readonly db: Database;

  constructor(dbPath: string, readonly readonlyMode = true) {
    this.db = new Database(dbPath, readonlyMode ? { readonly: true } : { create: true });
    if (!readonlyMode) {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
      this.db.exec('PRAGMA temp_store = MEMORY;');
      this.initSchema();
    }
  }

  close(): void {
    this.db.close();
  }

  initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS components (
        fw TEXT NOT NULL,
        slug TEXT NOT NULL,
        name TEXT NOT NULL,
        dir_name TEXT,
        doc_slug TEXT,
        kind TEXT NOT NULL,
        category TEXT NOT NULL,
        summary TEXT NOT NULL,
        has_js INTEGER NOT NULL,
        import_name TEXT,
        css_var_count INTEGER NOT NULL,
        demo_count INTEGER NOT NULL,
        related_json TEXT NOT NULL,
        source_path TEXT NOT NULL,
        source_hash TEXT NOT NULL,
        PRIMARY KEY (fw, slug)
      );

      CREATE TABLE IF NOT EXISTS modules (
        name TEXT PRIMARY KEY,
        summary TEXT NOT NULL,
        has_dts INTEGER NOT NULL,
        exports_json TEXT NOT NULL,
        source_path TEXT NOT NULL,
        source_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS docs (
        fw TEXT NOT NULL,
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        menu_order INTEGER NOT NULL,
        summary TEXT NOT NULL,
        markdown TEXT NOT NULL,
        sections_json TEXT NOT NULL,
        props_tables_json TEXT NOT NULL,
        code_blocks_json TEXT NOT NULL,
        source_path TEXT NOT NULL,
        source_hash TEXT NOT NULL,
        PRIMARY KEY (fw, slug)
      );

      CREATE TABLE IF NOT EXISTS apis (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        component_slug TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        signature TEXT NOT NULL,
        type TEXT NOT NULL,
        default_value TEXT,
        description TEXT NOT NULL,
        owner TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_apis_comp ON apis(component_slug);
      CREATE INDEX IF NOT EXISTS idx_apis_name ON apis(name);

      CREATE TABLE IF NOT EXISTS css_vars (
        component_slug TEXT NOT NULL,
        theme TEXT NOT NULL,
        name TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (component_slug, theme, name)
      );

      CREATE INDEX IF NOT EXISTS idx_css_vars_name ON css_vars(name);

      CREATE TABLE IF NOT EXISTS demos (
        fw TEXT NOT NULL,
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        component_slug TEXT NOT NULL,
        origin TEXT NOT NULL,
        filename TEXT NOT NULL,
        route_path TEXT,
        source TEXT NOT NULL,
        f7_modules_json TEXT NOT NULL,
        icons_json TEXT NOT NULL,
        classes_json TEXT NOT NULL,
        variants_json TEXT NOT NULL,
        source_path TEXT NOT NULL,
        source_hash TEXT NOT NULL,
        PRIMARY KEY (fw, slug)
      );

      CREATE TABLE IF NOT EXISTS icons (
        name TEXT PRIMARY KEY,
        icon_set TEXT NOT NULL,
        tokens TEXT NOT NULL,
        source_path TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS aliases (
        alias TEXT PRIMARY KEY,
        targets_json TEXT NOT NULL,
        note TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS fts_index USING fts5(
        kind UNINDEXED,
        fw UNINDEXED,
        slug UNINDEXED,
        title,
        aliases,
        keywords,
        body,
        tokenize='porter unicode61 remove_diacritics 2'
      );
    `);
  }

  rebuildFromBundle(bundle: RegistryBundle): void {
    const tx = this.db.transaction(() => {
      this.db.exec(`
        DELETE FROM meta;
        DELETE FROM components;
        DELETE FROM modules;
        DELETE FROM docs;
        DELETE FROM apis;
        DELETE FROM css_vars;
        DELETE FROM demos;
        DELETE FROM icons;
        DELETE FROM aliases;
        DELETE FROM fts_index;
      `);

      const insertMeta = this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
      insertMeta.run('schema_version', String(bundle.manifest.schema_version));
      insertMeta.run('f7_version', bundle.manifest.f7_version);
      insertMeta.run('built_at', bundle.manifest.built_at);
      insertMeta.run('manifest_json', JSON.stringify(bundle.manifest));

      const aliasMapByTarget = new Map<string, string[]>();
      const insertAlias = this.db.prepare('INSERT INTO aliases (alias, targets_json, note) VALUES (?, ?, ?)');
      for (const a of bundle.aliases) {
        insertAlias.run(a.alias, JSON.stringify(a.targets), a.note);
        for (const t of a.targets) {
          const arr = aliasMapByTarget.get(t) ?? [];
          arr.push(a.alias);
          aliasMapByTarget.set(t, arr);
        }
      }

      const insertFts = this.db.prepare(
        'INSERT INTO fts_index (kind, fw, slug, title, aliases, keywords, body) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );

      const insertComp = this.db.prepare(`
        INSERT INTO components (fw, slug, name, dir_name, doc_slug, kind, category, summary, has_js, import_name, css_var_count, demo_count, related_json, source_path, source_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const c of bundle.components) {
        insertComp.run(
          c.fw,
          c.slug,
          c.name,
          c.dir_name,
          c.doc_slug,
          c.kind,
          c.category,
          c.summary,
          c.has_js ? 1 : 0,
          c.import_name,
          c.css_var_count,
          c.demo_count,
          JSON.stringify(c.related),
          c.source_path,
          c.source_hash,
        );
        const targetAliases = [
          ...(aliasMapByTarget.get(c.slug) ?? []),
          ...(c.doc_slug ? aliasMapByTarget.get(c.doc_slug) ?? [] : []),
        ].join(' ');
        insertFts.run(
          'component',
          c.fw,
          c.slug,
          c.name,
          targetAliases,
          [c.slug, c.dir_name ?? '', c.doc_slug ?? '', c.category, c.kind, c.import_name ?? ''].join(' '),
          c.summary,
        );
      }

      const insertMod = this.db.prepare(`
        INSERT INTO modules (name, summary, has_dts, exports_json, source_path, source_hash)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const m of bundle.modules) {
        insertMod.run(m.name, m.summary, m.has_dts ? 1 : 0, JSON.stringify(m.exports), m.source_path, m.source_hash);
        insertFts.run('module', bundle.fw, m.name, m.name, '', m.exports.join(' '), m.summary);
      }

      const insertDoc = this.db.prepare(`
        INSERT INTO docs (fw, slug, title, category, menu_order, summary, markdown, sections_json, props_tables_json, code_blocks_json, source_path, source_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of bundle.docs) {
        insertDoc.run(
          d.fw,
          d.slug,
          d.title,
          d.category,
          d.menu_order,
          d.summary,
          d.markdown,
          JSON.stringify(d.sections),
          JSON.stringify(d.props_tables),
          JSON.stringify(d.code_blocks),
          d.source_path,
          d.source_hash,
        );
        const docAliases = (aliasMapByTarget.get(d.slug) ?? []).join(' ');
        insertFts.run(
          'doc',
          d.fw,
          d.slug,
          d.title,
          docAliases,
          `${d.slug} ${d.category} ${d.sections.map((s) => s.title).join(' ')}`,
          d.markdown.slice(0, 12000),
        );
      }

      const insertApi = this.db.prepare(`
        INSERT INTO apis (component_slug, kind, name, signature, type, default_value, description, owner)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of bundle.apis) {
        insertApi.run(a.component_slug, a.kind, a.name, a.signature, a.type, a.default_value, a.description, a.owner);
        insertFts.run(
          'api',
          bundle.fw,
          `${a.component_slug}.${a.name}`,
          `${a.component_slug}.${a.name}`,
          '',
          `${a.kind} ${a.owner} ${a.type}`,
          `${a.signature} ${a.description}`,
        );
      }

      const insertVar = this.db.prepare(`
        INSERT OR REPLACE INTO css_vars (component_slug, theme, name, value)
        VALUES (?, ?, ?, ?)
      `);
      for (const v of bundle.cssVars) {
        insertVar.run(v.component_slug, v.theme, v.name, v.value);
      }
      // Index css vars per component into FTS so searching "--f7-navbar" works quickly
      const varsByComp = new Map<string, string[]>();
      for (const v of bundle.cssVars) {
        const list = varsByComp.get(v.component_slug) ?? [];
        list.push(v.name);
        varsByComp.set(v.component_slug, list);
      }
      for (const [comp, names] of varsByComp) {
        insertFts.run('css-var', bundle.fw, comp, `${comp} CSS variables`, '', names.join(' '), names.join(' '));
      }

      const insertDemo = this.db.prepare(`
        INSERT INTO demos (fw, slug, title, component_slug, origin, filename, route_path, source, f7_modules_json, icons_json, classes_json, variants_json, source_path, source_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const dm of bundle.demos) {
        insertDemo.run(
          dm.fw,
          dm.slug,
          dm.title,
          dm.component_slug,
          dm.origin,
          dm.filename,
          dm.route_path,
          dm.source,
          JSON.stringify(dm.f7_modules),
          JSON.stringify(dm.icons),
          JSON.stringify(dm.classes),
          JSON.stringify(dm.variants),
          dm.source_path,
          dm.source_hash,
        );
        const demoAliases = (aliasMapByTarget.get(dm.component_slug) ?? []).join(' ');
        insertFts.run(
          'demo',
          dm.fw,
          dm.slug,
          dm.title,
          demoAliases,
          `${dm.slug} ${dm.component_slug} ${dm.variants.join(' ')} ${dm.f7_modules.join(' ')}`,
          dm.source.slice(0, 6000),
        );
      }

      const insertIcon = this.db.prepare('INSERT INTO icons (name, icon_set, tokens, source_path) VALUES (?, ?, ?, ?)');
      for (const ic of bundle.icons) {
        insertIcon.run(ic.name, ic.icon_set, ic.tokens, ic.source_path);
        insertFts.run('icon', 'all', ic.name, ic.name, '', ic.tokens, ic.icon_set);
      }
    });

    tx();
  }

  getManifest(): Manifest | null {
    const row = this.db.query("SELECT value FROM meta WHERE key = 'manifest_json'").get() as { value: string } | null;
    return row ? (JSON.parse(row.value) as Manifest) : null;
  }

  search(
    query: string,
    opts: { fw?: FrameworkId; kind?: string; limit?: number } = {},
  ): { hits: SearchHit[]; expandedTargets: string[] } {
    const fw = opts.fw ?? 'core';
    const kind = opts.kind ?? 'all';
    const limit = opts.limit ?? 15;
    const { terms, matchedTargets } = expandQueryAliases(query);

    const tokenParts = [...new Set([...terms, ...matchedTargets.flatMap((t) => t.split('-'))])].filter(
      (t) => t.length >= 2,
    );

    if (tokenParts.length === 0) {
      return { hits: [], expandedTargets: matchedTargets };
    }

    const matchExpr = tokenParts.map((t) => `"${t.replace(/"/g, '')}"*`).join(' OR ');
    const whereKind = kind !== 'all' ? 'AND kind = ?' : '';
    const params: (string | number)[] = [matchExpr, fw];
    if (kind !== 'all') params.push(kind);
    params.push(limit * 3);

    const rows = this.db
      .query(
        `
        SELECT
          kind,
          fw,
          slug,
          title,
          snippet(fts_index, 6, '', '', '...', 18) AS snippet,
          bm25(fts_index, 0.0, 0.0, 0.0, 10.0, 8.0, 4.0, 1.0) AS raw_score
        FROM fts_index
        WHERE fts_index MATCH ?
          AND (fw = ? OR fw = 'all')
          ${whereKind}
        ORDER BY raw_score ASC
        LIMIT ?
      `,
      )
      .all(...params) as { kind: string; fw: string; slug: string; title: string; snippet: string; raw_score: number }[];

    // Boost exact slug / alias target / component matches deterministically
    const scored = rows.map((r) => {
      let boost = 0;
      const lowerSlug = r.slug.toLowerCase();
      const lowerQuery = query.toLowerCase().trim();
      if (lowerSlug === lowerQuery) boost += 50;
      if (matchedTargets.includes(lowerSlug)) boost += 35;
      if (r.kind === 'component') boost += 8;
      if (r.kind === 'demo') boost += 4;
      if (r.kind === 'doc') boost += 3;
      const normalizedScore = Number((boost - r.raw_score).toFixed(4));
      return {
        kind: r.kind,
        fw: r.fw,
        slug: r.slug,
        title: r.title,
        snippet: (r.snippet || '').replace(/\s+/g, ' ').trim(),
        score: normalizedScore,
      };
    });

    // Deduplicate by kind+slug and sort descending
    const seen = new Set<string>();
    const hits: SearchHit[] = [];
    for (const item of scored.sort((a, b) => b.score - a.score)) {
      const k = `${item.kind}:${item.slug}`;
      if (seen.has(k)) continue;
      seen.add(k);
      hits.push(item);
      if (hits.length >= limit) break;
    }

    return { hits, expandedTargets: matchedTargets };
  }

  listComponents(fw: FrameworkId = 'core', filters: { category?: string; kind?: string; limit?: number } = {}): ComponentRecord[] {
    const conds = ['fw = ?'];
    const params: (string | number)[] = [fw];
    if (filters.category) {
      conds.push('LOWER(category) = LOWER(?)');
      params.push(filters.category);
    }
    if (filters.kind) {
      conds.push('kind = ?');
      params.push(filters.kind);
    }
    params.push(filters.limit ?? 500);

    const rows = this.db
      .query(`SELECT * FROM components WHERE ${conds.join(' AND ')} ORDER BY slug ASC LIMIT ?`)
      .all(...params) as Record<string, unknown>[];

    return rows.map((r) => ({
      fw: r.fw as FrameworkId,
      slug: String(r.slug),
      name: String(r.name),
      dir_name: r.dir_name ? String(r.dir_name) : null,
      doc_slug: r.doc_slug ? String(r.doc_slug) : null,
      kind: r.kind as ComponentRecord['kind'],
      category: String(r.category),
      summary: String(r.summary),
      has_js: Boolean(r.has_js),
      import_name: r.import_name ? String(r.import_name) : null,
      css_var_count: Number(r.css_var_count),
      demo_count: Number(r.demo_count),
      related: JSON.parse(String(r.related_json || '[]')),
      source_path: String(r.source_path),
      source_hash: String(r.source_hash),
    }));
  }

  listModules(): ModuleRecord[] {
    const rows = this.db.query('SELECT * FROM modules ORDER BY name ASC').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      name: String(r.name),
      summary: String(r.summary),
      has_dts: Boolean(r.has_dts),
      exports: JSON.parse(String(r.exports_json || '[]')),
      source_path: String(r.source_path),
      source_hash: String(r.source_hash),
    }));
  }

  listDocs(fw: FrameworkId = 'core', category?: string, limit = 500): DocRecord[] {
    const conds = ['fw = ?'];
    const params: (string | number)[] = [fw];
    if (category) {
      conds.push('LOWER(category) = LOWER(?)');
      params.push(category);
    }
    params.push(limit);

    const rows = this.db
      .query(`SELECT * FROM docs WHERE ${conds.join(' AND ')} ORDER BY menu_order ASC, slug ASC LIMIT ?`)
      .all(...params) as Record<string, unknown>[];

    return rows.map(mapDocRow);
  }

  listDemos(fw: FrameworkId = 'core', componentSlug?: string, limit = 500): DemoRecord[] {
    const conds = ['fw = ?'];
    const params: (string | number)[] = [fw];
    if (componentSlug) {
      conds.push('component_slug = ?');
      params.push(componentSlug);
    }
    params.push(limit);

    const rows = this.db
      .query(`SELECT * FROM demos WHERE ${conds.join(' AND ')} ORDER BY slug ASC LIMIT ?`)
      .all(...params) as Record<string, unknown>[];

    return rows.map(mapDemoRow);
  }

  getComponent(slug: string, fw: FrameworkId = 'core'): ComponentRecord | null {
    const row = this.db
      .query('SELECT * FROM components WHERE fw = ? AND (slug = ? OR dir_name = ? OR doc_slug = ?) LIMIT 1')
      .get(fw, slug, slug, slug) as Record<string, unknown> | null;
    if (!row) return null;
    return {
      fw: row.fw as FrameworkId,
      slug: String(row.slug),
      name: String(row.name),
      dir_name: row.dir_name ? String(row.dir_name) : null,
      doc_slug: row.doc_slug ? String(row.doc_slug) : null,
      kind: row.kind as ComponentRecord['kind'],
      category: String(row.category),
      summary: String(row.summary),
      has_js: Boolean(row.has_js),
      import_name: row.import_name ? String(row.import_name) : null,
      css_var_count: Number(row.css_var_count),
      demo_count: Number(row.demo_count),
      related: JSON.parse(String(row.related_json || '[]')),
      source_path: String(row.source_path),
      source_hash: String(row.source_hash),
    };
  }

  getDoc(slug: string, fw: FrameworkId = 'core'): DocRecord | null {
    const row = this.db
      .query('SELECT * FROM docs WHERE fw = ? AND slug = ? LIMIT 1')
      .get(fw, slug) as Record<string, unknown> | null;
    return row ? mapDocRow(row) : null;
  }

  getDemo(slug: string, fw: FrameworkId = 'core'): DemoRecord | null {
    const row = this.db
      .query('SELECT * FROM demos WHERE fw = ? AND slug = ? LIMIT 1')
      .get(fw, slug) as Record<string, unknown> | null;
    return row ? mapDemoRow(row) : null;
  }

  getApis(componentSlugs: string[], kind?: string): ApiRecord[] {
    if (componentSlugs.length === 0) return [];
    const placeholders = componentSlugs.map(() => '?').join(',');
    const params: string[] = [...componentSlugs];
    let sql = `SELECT * FROM apis WHERE component_slug IN (${placeholders})`;
    if (kind) {
      sql += ' AND kind = ?';
      params.push(kind);
    }
    sql += ' ORDER BY id ASC';
    const rows = this.db.query(sql).all(...params) as Record<string, unknown>[];
    return rows.map(mapApiRow);
  }

  lookupApiSymbol(symbol: string, kind?: string, limit = 25): ApiRecord[] {
    const dotIdx = symbol.indexOf('.');
    const params: (string | number)[] = [];
    let sql = 'SELECT * FROM apis WHERE ';
    if (dotIdx > 0) {
      const comp = symbol.slice(0, dotIdx);
      const name = symbol.slice(dotIdx + 1);
      sql += '(LOWER(name) = LOWER(?) OR LOWER(name) LIKE LOWER(?) OR ((LOWER(component_slug) = LOWER(?) OR LOWER(owner) LIKE LOWER(?)) AND LOWER(name) LIKE LOWER(?)))';
      params.push(symbol, `%${symbol}%`, comp, `%${comp}%`, `%${name}%`);
    } else {
      sql += 'LOWER(name) LIKE LOWER(?)';
      params.push(`%${symbol}%`);
    }
    if (kind) {
      sql += ' AND kind = ?';
      params.push(kind);
    }
    sql += ' ORDER BY CASE WHEN LOWER(name) = LOWER(?) THEN 0 WHEN LOWER(name) = LOWER(?) THEN 1 ELSE 2 END, id ASC LIMIT ?';
    params.push(symbol, dotIdx > 0 ? symbol.slice(dotIdx + 1) : symbol, limit);

    const rows = this.db.query(sql).all(...params) as Record<string, unknown>[];
    return rows.map(mapApiRow);
  }

  getCssVars(componentSlugs: string[], theme?: string, filter?: string): CssVarRecord[] {
    if (componentSlugs.length === 0) return [];
    const placeholders = componentSlugs.map(() => '?').join(',');
    const params: string[] = [...componentSlugs];
    let sql = `SELECT * FROM css_vars WHERE component_slug IN (${placeholders})`;
    if (theme && theme !== 'all') {
      sql += ' AND theme = ?';
      params.push(theme);
    }
    if (filter) {
      sql += ' AND LOWER(name) LIKE LOWER(?)';
      params.push(`%${filter}%`);
    }
    sql += ' ORDER BY theme ASC, name ASC';
    const rows = this.db.query(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => ({
      component_slug: String(r.component_slug),
      theme: r.theme as CssVarRecord['theme'],
      name: String(r.name),
      value: String(r.value),
    }));
  }

  hasCssVarName(varName: string): boolean {
    const row = this.db.query('SELECT 1 FROM css_vars WHERE name = ? LIMIT 1').get(varName);
    return Boolean(row);
  }

  searchIcons(query?: string, limit = 30): IconRecord[] {
    if (!query || !query.trim()) {
      const rows = this.db.query('SELECT * FROM icons ORDER BY name ASC LIMIT ?').all(limit) as Record<string, unknown>[];
      return rows.map(mapIconRow);
    }
    const q = `%${query.trim().toLowerCase().replace(/\s+/g, '_')}%`;
    const qSpace = `%${query.trim().toLowerCase()}%`;
    const rows = this.db
      .query(
        `
        SELECT * FROM icons
        WHERE LOWER(name) LIKE ? OR LOWER(tokens) LIKE ?
        ORDER BY CASE WHEN LOWER(name) = LOWER(?) THEN 0 WHEN LOWER(name) LIKE ? THEN 1 ELSE 2 END, name ASC
        LIMIT ?
      `,
      )
      .all(q, qSpace, query.trim(), `${query.trim().toLowerCase()}%`, limit) as Record<string, unknown>[];
    return rows.map(mapIconRow);
  }

  verifyIcons(names: string[]): { valid: string[]; invalid: { name: string; suggestions: string[] }[] } {
    const valid: string[] = [];
    const invalid: { name: string; suggestions: string[] }[] = [];
    const checkStmt = this.db.prepare('SELECT 1 FROM icons WHERE name = ? LIMIT 1');

    for (const raw of names) {
      const name = raw.replace(/^f7:/, '').trim();
      if (!name) continue;
      if (checkStmt.get(name)) {
        valid.push(name);
      } else {
        const firstTok = name.split('_')[0] || name;
        const suggestions = this.searchIcons(firstTok, 5).map((i) => i.name);
        invalid.push({ name, suggestions });
      }
    }
    return { valid, invalid };
  }
}

function mapDocRow(r: Record<string, unknown>): DocRecord {
  return {
    fw: r.fw as FrameworkId,
    slug: String(r.slug),
    title: String(r.title),
    category: String(r.category),
    menu_order: Number(r.menu_order),
    summary: String(r.summary),
    markdown: String(r.markdown),
    sections: JSON.parse(String(r.sections_json || '[]')),
    props_tables: JSON.parse(String(r.props_tables_json || '[]')),
    code_blocks: JSON.parse(String(r.code_blocks_json || '[]')),
    source_path: String(r.source_path),
    source_hash: String(r.source_hash),
  };
}

function mapDemoRow(r: Record<string, unknown>): DemoRecord {
  return {
    fw: r.fw as FrameworkId,
    slug: String(r.slug),
    title: String(r.title),
    component_slug: String(r.component_slug),
    origin: r.origin as DemoRecord['origin'],
    filename: String(r.filename),
    route_path: r.route_path ? String(r.route_path) : null,
    source: String(r.source),
    f7_modules: JSON.parse(String(r.f7_modules_json || '[]')),
    icons: JSON.parse(String(r.icons_json || '[]')),
    classes: JSON.parse(String(r.classes_json || '[]')),
    variants: JSON.parse(String(r.variants_json || '[]')),
    source_path: String(r.source_path),
    source_hash: String(r.source_hash),
  };
}

function mapApiRow(r: Record<string, unknown>): ApiRecord {
  return {
    id: Number(r.id),
    component_slug: String(r.component_slug),
    kind: r.kind as ApiRecord['kind'],
    name: String(r.name),
    signature: String(r.signature),
    type: String(r.type),
    default_value: r.default_value ? String(r.default_value) : null,
    description: String(r.description),
    owner: String(r.owner),
  };
}

function mapIconRow(r: Record<string, unknown>): IconRecord {
  return {
    name: String(r.name),
    icon_set: r.icon_set as IconRecord['icon_set'],
    tokens: String(r.tokens),
    source_path: String(r.source_path),
  };
}

export function openRegistryDb(registryDir: string): F7Database {
  const dbPath = path.join(registryDir, 'index.db');
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Registry database not found at ${dbPath}`);
  }
  return new F7Database(dbPath, true);
}
