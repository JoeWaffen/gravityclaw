import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");
const DB_PATH = path.join(DATA_DIR, "memory.db");

// Ensure data directory exists
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent performance
db.pragma("journal_mode = WAL");

// ── Schema ──────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL,
    category TEXT DEFAULT 'general',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
    content,
    category,
    content=memories,
    content_rowid=id
  );

  -- Trigger: keep FTS in sync on INSERT
  CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
    INSERT INTO memories_fts(rowid, content, category)
    VALUES (new.id, new.content, new.category);
  END;

  -- Trigger: keep FTS in sync on DELETE
  CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
    INSERT INTO memories_fts(memories_fts, rowid, content, category)
    VALUES ('delete', old.id, old.content, old.category);
  END;

  -- Trigger: keep FTS in sync on UPDATE
  CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
    INSERT INTO memories_fts(memories_fts, rowid, content, category)
    VALUES ('delete', old.id, old.content, old.category);
    INSERT INTO memories_fts(rowid, content, category)
    VALUES (new.id, new.content, new.category);
  END;
`);

// ── Prepared statements ─────────────────────────────────────────────

const insertStmt = db.prepare(
    `INSERT INTO memories (content, category) VALUES (?, ?)`
);

const searchStmt = db.prepare(`
  SELECT m.id, m.content, m.category, m.created_at
  FROM memories_fts f
  JOIN memories m ON f.rowid = m.id
  WHERE memories_fts MATCH ?
  ORDER BY rank
  LIMIT ?
`);

const deleteStmt = db.prepare(`DELETE FROM memories WHERE id = ?`);

const recentStmt = db.prepare(`
  SELECT id, content, category, created_at
  FROM memories
  ORDER BY created_at DESC
  LIMIT ?
`);

const countStmt = db.prepare(`SELECT COUNT(*) as count FROM memories`);

// ── Public API ──────────────────────────────────────────────────────

export interface Memory {
    id: number;
    content: string;
    category: string;
    created_at: string;
}

/**
 * Save a new memory.
 */
export function saveMemory(content: string, category = "general"): Memory {
    const result = insertStmt.run(content, category);
    return {
        id: result.lastInsertRowid as number,
        content,
        category,
        created_at: new Date().toISOString(),
    };
}

/**
 * Full-text search across memories.
 * Uses FTS5 ranking for relevance ordering.
 */
export function searchMemories(query: string, limit = 5): Memory[] {
    try {
        // FTS5 query: wrap each word in quotes for phrase-safe search
        const ftsQuery = query
            .split(/\s+/)
            .filter(Boolean)
            .map((word) => `"${word.replace(/"/g, '""')}"`)
            .join(" OR ");

        if (!ftsQuery) return [];
        return searchStmt.all(ftsQuery, limit) as Memory[];
    } catch {
        // If FTS query fails (bad syntax), fall back to LIKE search
        const likeStmt = db.prepare(`
      SELECT id, content, category, created_at
      FROM memories
      WHERE content LIKE ?
      ORDER BY created_at DESC
      LIMIT ?
    `);
        return likeStmt.all(`%${query}%`, limit) as Memory[];
    }
}

/**
 * Delete a memory by ID. Returns true if deleted, false if not found.
 */
export function deleteMemory(id: number): boolean {
    const result = deleteStmt.run(id);
    return result.changes > 0;
}

/**
 * Get the most recent memories.
 */
export function getRecentMemories(limit = 10): Memory[] {
    return recentStmt.all(limit) as Memory[];
}

/**
 * Get total memory count.
 */
export function getMemoryCount(): number {
    return (countStmt.get() as { count: number }).count;
}

/**
 * Close the database connection. Call on shutdown.
 */
export function closeMemoryDb(): void {
    db.close();
    console.log("💾 Memory database closed");
}

console.log(`💾 Memory database ready (${getMemoryCount()} memories stored)`);
