import Database from "better-sqlite3";
import { mkdirSync } from "fs";
import path from "path";

export type SessionSummary = {
  id: string;
  name: string;
  totalItems: number;
  taggedItems: number;
  tagCount: number;
  createdAt: string;
  updatedAt: string;
};

export type Tag = {
  id: string;
  sessionId: string;
  name: string;
  itemCount: number;
  createdAt: string;
};

export type Item = {
  id: string;
  sessionId: string;
  content: string;
  position: number;
  tagId: string | null;
  tagName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SubcategoryCluster = {
  id: string;
  name: string;
  position: number;
  items: Item[];
};

type DatabaseHandle = Database.Database;

const globalForDb = globalThis as typeof globalThis & {
  __scrollAnythingDb?: DatabaseHandle;
};

function databasePath() {
  const configuredPath = process.env.SQLITE_PATH;
  if (!configuredPath) {
    return path.join(process.cwd(), "data", "scroll-anything.sqlite");
  }

  if (path.isAbsolute(configuredPath)) {
    return configuredPath;
  }

  return path.join(process.cwd(), "data", path.basename(configuredPath));
}

function now() {
  return new Date().toISOString();
}

export function getDb() {
  if (!globalForDb.__scrollAnythingDb) {
    const dbPath = databasePath();
    mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    initialize(db);
    globalForDb.__scrollAnythingDb = db;
  }

  return globalForDb.__scrollAnythingDb;
}

function initialize(db: DatabaseHandle) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      item_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      UNIQUE(session_id, name)
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      position INTEGER NOT NULL,
      tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(session_id, position)
    );

    CREATE TABLE IF NOT EXISTS subcategory_runs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      source_tag_id TEXT REFERENCES tags(id) ON DELETE CASCADE,
      threshold REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subcategories (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES subcategory_runs(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subcategory_items (
      subcategory_id TEXT NOT NULL REFERENCES subcategories(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      PRIMARY KEY(subcategory_id, item_id)
    );

    CREATE INDEX IF NOT EXISTS idx_tags_session ON tags(session_id);
    CREATE INDEX IF NOT EXISTS idx_items_session_position ON items(session_id, position);
    CREATE INDEX IF NOT EXISTS idx_items_session_tag ON items(session_id, tag_id);
    CREATE INDEX IF NOT EXISTS idx_subcategory_runs_source ON subcategory_runs(session_id, source_tag_id, created_at);
  `);
}

function mapSession(row: Record<string, unknown>): SessionSummary {
  return {
    id: String(row.id),
    name: String(row.name),
    totalItems: Number(row.totalItems ?? 0),
    taggedItems: Number(row.taggedItems ?? 0),
    tagCount: Number(row.tagCount ?? 0),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt)
  };
}

function mapTag(row: Record<string, unknown>): Tag {
  return {
    id: String(row.id),
    sessionId: String(row.sessionId),
    name: String(row.name),
    itemCount: Number(row.itemCount ?? 0),
    createdAt: String(row.createdAt)
  };
}

function mapItem(row: Record<string, unknown>): Item {
  return {
    id: String(row.id),
    sessionId: String(row.sessionId),
    content: String(row.content),
    position: Number(row.position),
    tagId: row.tagId ? String(row.tagId) : null,
    tagName: row.tagName ? String(row.tagName) : null,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt)
  };
}

export function listSessions() {
  const rows = getDb()
    .prepare(
      `
      SELECT
        s.id,
        s.name,
        s.item_count AS totalItems,
        COALESCE(SUM(CASE WHEN i.tag_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS taggedItems,
        (SELECT COUNT(*) FROM tags t WHERE t.session_id = s.id) AS tagCount,
        s.created_at AS createdAt,
        s.updated_at AS updatedAt
      FROM sessions s
      LEFT JOIN items i ON i.session_id = s.id
      GROUP BY s.id
      ORDER BY s.updated_at DESC
    `
    )
    .all() as Record<string, unknown>[];

  return rows.map(mapSession);
}

export function createSession(name: string, rawLines: string[]) {
  const lines = rawLines.map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) {
    throw new Error("Add at least one line-separated item.");
  }

  const db = getDb();
  const createdAt = now();
  const sessionId = crypto.randomUUID();
  const insertSession = db.prepare(
    "INSERT INTO sessions (id, name, item_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
  );
  const insertItem = db.prepare(
    "INSERT INTO items (id, session_id, content, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  );

  const write = db.transaction(() => {
    insertSession.run(
      sessionId,
      name.trim() || `Set ${new Date().toLocaleDateString()}`,
      lines.length,
      createdAt,
      createdAt
    );
    lines.forEach((content, index) => {
      insertItem.run(
        crypto.randomUUID(),
        sessionId,
        content,
        index,
        createdAt,
        createdAt
      );
    });
  });

  write();
  return getSession(sessionId);
}

export function getSession(sessionId: string) {
  const row = getDb()
    .prepare(
      `
      SELECT
        s.id,
        s.name,
        s.item_count AS totalItems,
        COALESCE(SUM(CASE WHEN i.tag_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS taggedItems,
        (SELECT COUNT(*) FROM tags t WHERE t.session_id = s.id) AS tagCount,
        s.created_at AS createdAt,
        s.updated_at AS updatedAt
      FROM sessions s
      LEFT JOIN items i ON i.session_id = s.id
      WHERE s.id = ?
      GROUP BY s.id
    `
    )
    .get(sessionId) as Record<string, unknown> | undefined;

  return row ? mapSession(row) : null;
}

export function deleteSession(sessionId: string) {
  const result = getDb()
    .prepare("DELETE FROM sessions WHERE id = ?")
    .run(sessionId);
  return result.changes > 0;
}

export function listTags(sessionId: string) {
  const rows = getDb()
    .prepare(
      `
      SELECT
        t.id,
        t.session_id AS sessionId,
        t.name,
        COUNT(i.id) AS itemCount,
        t.created_at AS createdAt
      FROM tags t
      LEFT JOIN items i ON i.tag_id = t.id
      WHERE t.session_id = ?
      GROUP BY t.id
      ORDER BY t.created_at ASC
    `
    )
    .all(sessionId) as Record<string, unknown>[];

  return rows.map(mapTag);
}

export function createTag(sessionId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Tag name is required.");
  }

  const db = getDb();
  const existing = db
    .prepare(
      "SELECT id, session_id AS sessionId, name, 0 AS itemCount, created_at AS createdAt FROM tags WHERE session_id = ? AND name = ? COLLATE NOCASE"
    )
    .get(sessionId, trimmed) as Record<string, unknown> | undefined;

  if (existing) {
    return mapTag(existing);
  }

  const id = crypto.randomUUID();
  const createdAt = now();
  const write = db.transaction(() => {
    db.prepare(
      "INSERT INTO tags (id, session_id, name, created_at) VALUES (?, ?, ?, ?)"
    ).run(id, sessionId, trimmed, createdAt);
    touchSession(sessionId);
  });
  write();

  return mapTag({
    id,
    sessionId,
    name: trimmed,
    itemCount: 0,
    createdAt
  });
}

export function listItems({
  sessionId,
  tagId,
  limit = 100,
  offset = 0
}: {
  sessionId: string;
  tagId?: string | null;
  limit?: number;
  offset?: number;
}) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(limit, 10000));
  const safeOffset = Math.max(0, offset);
  let rows: Record<string, unknown>[];
  let totalRow: { total: number } | undefined;

  if (tagId === null) {
    rows = db
      .prepare(
        `
        SELECT
          i.id,
          i.session_id AS sessionId,
          i.content,
          i.position,
          i.tag_id AS tagId,
          t.name AS tagName,
          i.created_at AS createdAt,
          i.updated_at AS updatedAt
        FROM items i
        LEFT JOIN tags t ON t.id = i.tag_id
        WHERE i.session_id = ? AND i.tag_id IS NULL
        ORDER BY i.position ASC
        LIMIT ? OFFSET ?
      `
      )
      .all(sessionId, safeLimit, safeOffset) as Record<string, unknown>[];
    totalRow = db
      .prepare(
        "SELECT COUNT(*) AS total FROM items WHERE session_id = ? AND tag_id IS NULL"
      )
      .get(sessionId) as { total: number } | undefined;
  } else if (tagId) {
    rows = db
      .prepare(
        `
        SELECT
          i.id,
          i.session_id AS sessionId,
          i.content,
          i.position,
          i.tag_id AS tagId,
          t.name AS tagName,
          i.created_at AS createdAt,
          i.updated_at AS updatedAt
        FROM items i
        LEFT JOIN tags t ON t.id = i.tag_id
        WHERE i.session_id = ? AND i.tag_id = ?
        ORDER BY i.position ASC
        LIMIT ? OFFSET ?
      `
      )
      .all(sessionId, tagId, safeLimit, safeOffset) as Record<
      string,
      unknown
    >[];
    totalRow = db
      .prepare(
        "SELECT COUNT(*) AS total FROM items WHERE session_id = ? AND tag_id = ?"
      )
      .get(sessionId, tagId) as { total: number } | undefined;
  } else {
    rows = db
      .prepare(
        `
        SELECT
          i.id,
          i.session_id AS sessionId,
          i.content,
          i.position,
          i.tag_id AS tagId,
          t.name AS tagName,
          i.created_at AS createdAt,
          i.updated_at AS updatedAt
        FROM items i
        LEFT JOIN tags t ON t.id = i.tag_id
        WHERE i.session_id = ?
        ORDER BY i.position ASC
        LIMIT ? OFFSET ?
      `
      )
      .all(sessionId, safeLimit, safeOffset) as Record<string, unknown>[];
    totalRow = db
      .prepare("SELECT COUNT(*) AS total FROM items WHERE session_id = ?")
      .get(sessionId) as { total: number } | undefined;
  }

  return {
    items: rows.map(mapItem),
    total: Number(totalRow?.total ?? 0),
    hasMore: safeOffset + rows.length < Number(totalRow?.total ?? 0)
  };
}

export function getItem(itemId: string) {
  const row = getDb()
    .prepare(
      `
      SELECT
        i.id,
        i.session_id AS sessionId,
        i.content,
        i.position,
        i.tag_id AS tagId,
        t.name AS tagName,
        i.created_at AS createdAt,
        i.updated_at AS updatedAt
      FROM items i
      LEFT JOIN tags t ON t.id = i.tag_id
      WHERE i.id = ?
    `
    )
    .get(itemId) as Record<string, unknown> | undefined;

  return row ? mapItem(row) : null;
}

export function assignItemTag(itemId: string, tagId: string | null) {
  const db = getDb();
  const item = getItem(itemId);
  if (!item) {
    throw new Error("Item not found.");
  }

  if (tagId) {
    const tag = db
      .prepare("SELECT id FROM tags WHERE id = ? AND session_id = ?")
      .get(tagId, item.sessionId);
    if (!tag) {
      throw new Error("Tag does not belong to this session.");
    }
  }

  const updatedAt = now();
  const write = db.transaction(() => {
    db.prepare("UPDATE items SET tag_id = ?, updated_at = ? WHERE id = ?").run(
      tagId,
      updatedAt,
      itemId
    );
    touchSession(item.sessionId);
  });
  write();

  return getItem(itemId);
}

export function classificationExamples(sessionId: string, limit = 40) {
  const rows = getDb()
    .prepare(
      `
      SELECT
        i.content,
        t.name AS tagName
      FROM items i
      JOIN tags t ON t.id = i.tag_id
      WHERE i.session_id = ?
      ORDER BY i.updated_at DESC
      LIMIT ?
    `
    )
    .all(sessionId, limit) as { content: string; tagName: string }[];

  return rows;
}

export function itemsForSource(sessionId: string, sourceTagId: string | null) {
  const result = listItems({
    sessionId,
    tagId: sourceTagId,
    limit: 10000,
    offset: 0
  });
  return result.items;
}

export function replaceSubcategories({
  sessionId,
  sourceTagId,
  threshold,
  clusters
}: {
  sessionId: string;
  sourceTagId: string | null;
  threshold: number;
  clusters: { name: string; items: Item[] }[];
}) {
  const db = getDb();
  const runId = crypto.randomUUID();
  const createdAt = now();
  const deleteRuns = sourceTagId
    ? db.prepare(
        "DELETE FROM subcategory_runs WHERE session_id = ? AND source_tag_id = ?"
      )
    : db.prepare(
        "DELETE FROM subcategory_runs WHERE session_id = ? AND source_tag_id IS NULL"
      );
  const insertRun = db.prepare(
    "INSERT INTO subcategory_runs (id, session_id, source_tag_id, threshold, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const insertCluster = db.prepare(
    "INSERT INTO subcategories (id, run_id, name, position) VALUES (?, ?, ?, ?)"
  );
  const insertItem = db.prepare(
    "INSERT INTO subcategory_items (subcategory_id, item_id, position) VALUES (?, ?, ?)"
  );

  const write = db.transaction(() => {
    if (sourceTagId) {
      deleteRuns.run(sessionId, sourceTagId);
    } else {
      deleteRuns.run(sessionId);
    }
    insertRun.run(runId, sessionId, sourceTagId, threshold, createdAt);
    clusters.forEach((cluster, clusterIndex) => {
      const subcategoryId = crypto.randomUUID();
      insertCluster.run(subcategoryId, runId, cluster.name, clusterIndex);
      cluster.items.forEach((item, itemIndex) => {
        insertItem.run(subcategoryId, item.id, itemIndex);
      });
    });
    touchSession(sessionId);
  });

  write();
  return getLatestSubcategories(sessionId, sourceTagId);
}

export function getLatestSubcategories(
  sessionId: string,
  sourceTagId: string | null
) {
  const db = getDb();
  const run = db
    .prepare(
      `
      SELECT id, threshold, created_at AS createdAt
      FROM subcategory_runs
      WHERE session_id = ?
        AND ((? IS NULL AND source_tag_id IS NULL) OR source_tag_id = ?)
      ORDER BY created_at DESC
      LIMIT 1
    `
    )
    .get(sessionId, sourceTagId, sourceTagId) as
    | { id: string; threshold: number; createdAt: string }
    | undefined;

  if (!run) {
    return null;
  }

  const clusterRows = db
    .prepare(
      `
      SELECT id, name, position
      FROM subcategories
      WHERE run_id = ?
      ORDER BY position ASC
    `
    )
    .all(run.id) as { id: string; name: string; position: number }[];

  const itemStatement = db.prepare(
    `
    SELECT
      i.id,
      i.session_id AS sessionId,
      i.content,
      i.position,
      i.tag_id AS tagId,
      t.name AS tagName,
      i.created_at AS createdAt,
      i.updated_at AS updatedAt
    FROM subcategory_items si
    JOIN items i ON i.id = si.item_id
    LEFT JOIN tags t ON t.id = i.tag_id
    WHERE si.subcategory_id = ?
    ORDER BY si.position ASC
  `
  );

  const clusters: SubcategoryCluster[] = clusterRows.map((cluster) => ({
    id: cluster.id,
    name: cluster.name,
    position: cluster.position,
    items: (itemStatement.all(cluster.id) as Record<string, unknown>[]).map(
      mapItem
    )
  }));

  return {
    id: run.id,
    threshold: Number(run.threshold),
    createdAt: run.createdAt,
    clusters
  };
}

export function exportSession(sessionId: string) {
  const session = getSession(sessionId);
  if (!session) {
    return null;
  }

  const db = getDb();
  const tags = listTags(sessionId);
  const { items } = listItems({ sessionId, limit: 10000, offset: 0 });
  const itemsByTag = new Map<string | null, Item[]>();
  for (const item of items) {
    const key = item.tagId ?? null;
    itemsByTag.set(key, [...(itemsByTag.get(key) ?? []), item]);
  }

  const categories = [
    {
      id: null,
      name: "Uncategorized",
      itemCount: itemsByTag.get(null)?.length ?? 0,
      items: itemsByTag.get(null) ?? []
    },
    ...tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      itemCount: itemsByTag.get(tag.id)?.length ?? 0,
      items: itemsByTag.get(tag.id) ?? []
    }))
  ];

  const runRows = db
    .prepare(
      `
      SELECT
        r.id,
        r.source_tag_id AS sourceTagId,
        t.name AS sourceTagName,
        r.threshold,
        r.created_at AS createdAt
      FROM subcategory_runs r
      LEFT JOIN tags t ON t.id = r.source_tag_id
      WHERE r.session_id = ?
      ORDER BY r.created_at DESC
    `
    )
    .all(sessionId) as Array<{
    id: string;
    sourceTagId: string | null;
    sourceTagName: string | null;
    threshold: number;
    createdAt: string;
  }>;

  const clusterStatement = db.prepare(
    `
    SELECT id, name, position
    FROM subcategories
    WHERE run_id = ?
    ORDER BY position ASC
  `
  );
  const clusterItemStatement = db.prepare(
    `
    SELECT
      i.id,
      i.session_id AS sessionId,
      i.content,
      i.position,
      i.tag_id AS tagId,
      t.name AS tagName,
      i.created_at AS createdAt,
      i.updated_at AS updatedAt
    FROM subcategory_items si
    JOIN items i ON i.id = si.item_id
    LEFT JOIN tags t ON t.id = i.tag_id
    WHERE si.subcategory_id = ?
    ORDER BY si.position ASC
  `
  );

  const subcategoryRuns = runRows.map((run) => {
    const clusters = (
      clusterStatement.all(run.id) as Array<{
        id: string;
        name: string;
        position: number;
      }>
    ).map((cluster) => ({
      ...cluster,
      items: (
        clusterItemStatement.all(cluster.id) as Record<string, unknown>[]
      ).map(mapItem)
    }));

    return {
      id: run.id,
      sourceTagId: run.sourceTagId,
      sourceTagName: run.sourceTagName ?? "Uncategorized",
      threshold: Number(run.threshold),
      createdAt: run.createdAt,
      clusters
    };
  });

  return {
    format: "scroll-anything.session.v1",
    exportedAt: now(),
    session,
    tags,
    items,
    categories,
    itemTagPairs: items.map((item) => ({
      itemId: item.id,
      item: item.content,
      tagId: item.tagId,
      tag: item.tagName
    })),
    subcategoryRuns
  };
}

function touchSession(sessionId: string) {
  getDb()
    .prepare("UPDATE sessions SET updated_at = ? WHERE id = ?")
    .run(now(), sessionId);
}
