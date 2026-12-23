/** Durable task progress. No hooks, prompts or replies are written to the log. */
import { DatabaseSync } from 'node:sqlite'
import { LiveError, type LiveTurn, type Request } from './protocol.ts'

type Update = { turn: LiveTurn; task: string; client: string; text: string; status: 'active' | 'done' }
type Entry = Update & { seq: number; time: string }
type Summary = Pick<Entry, 'task' | 'client' | 'seq' | 'time' | 'status'> & { preview: string }
const PAGE = 50
const SCHEMA_VERSION = 4
const latest = 'seq IN (SELECT max(seq) FROM updates GROUP BY task)'

/** A task is identified by its exact normalized name. Its newest update determines its state. */
export class History {
  private readonly db: DatabaseSync

  constructor(filename: string, readonly taskLimit: number, private readonly idleDays: number) {
    this.db = new DatabaseSync(filename)
    try {
      const version = this.db.prepare('PRAGMA user_version').get()?.user_version
      if (version !== 0 && version !== SCHEMA_VERSION) throw new Error('Unsupported Live database version')
      this.db.function('fold', { deterministic: true }, value => String(value ?? '').normalize().toLowerCase())
      this.db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS updates (
          seq INTEGER PRIMARY KEY, turn TEXT NOT NULL UNIQUE, task TEXT NOT NULL,
          client TEXT NOT NULL, text TEXT NOT NULL, time TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('active', 'done'))
        ) STRICT;
        CREATE INDEX IF NOT EXISTS by_task ON updates(task, seq);
        PRAGMA user_version = ${SCHEMA_VERSION};
      `)
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  /**
   * Limit only automatic discovery. An explicit read can still retrieve every task.
   * @param recent - tasks selected by this window, newest first.
   * @returns a bounded name directory and the number of other tasks.
   */
  directory(recent: string[]) {
    const cutoff = new Date(Date.now() - this.idleDays * 86_400_000).toISOString()
    const rows = this.db.prepare(`
      SELECT task FROM updates WHERE ${latest} AND status = 'active' AND time >= ?
      ORDER BY coalesce((SELECT key FROM json_each(?) WHERE value = task), ?) ASC, seq DESC LIMIT ?
    `).all(cutoff, JSON.stringify(recent), recent.length, this.taskLimit) as Array<{ task: string }>
    const count = this.db.prepare('SELECT count(DISTINCT task) AS n FROM updates').get()
    return { tasks: rows.map(row => row.task), more: Number(count?.n) - rows.length }
  }

  /**
   * Explicit directory reads include completed and idle tasks.
   * @param input - optional literal name fragment and exclusive sequence bound.
   * @returns latest update previews, newest first.
   */
  list({ query, before = Number.MAX_SAFE_INTEGER }: Pick<Extract<Request, { op: 'list' }>, 'query' | 'before'> = {}) {
    const end = this.db.prepare('SELECT coalesce(max(seq), 0) AS seq FROM updates').get()
    const rows = this.db.prepare(`
      SELECT task, seq, client, substr(text, 1, 120) AS preview, time, status FROM updates
      WHERE ${latest} AND seq < ? AND ($query IS NULL OR instr(fold(task), fold($query)))
      ORDER BY seq DESC LIMIT ?
    `).all({ $query: query ?? null }, before, PAGE + 1) as Summary[]
    return { latest: Number(end?.seq), tasks: rows.slice(0, PAGE), more: rows.length > PAGE }
  }

  /**
   * Read the newest page in an exclusive range.
   * @param input - optional exact task, text fragment and sequence bounds.
   * @returns updates in chronological order and whether older matches remain.
   */
  read({ task, query, before = Number.MAX_SAFE_INTEGER, after = 0 }: Extract<Request, { op: 'read' }>) {
    const sql = 'SELECT * FROM updates WHERE seq > ? AND seq < ?' + (task ? ' AND task = ?' : '') +
      ' AND ($query IS NULL OR instr(fold(text), fold($query)) OR instr(fold(task), fold($query))) ORDER BY seq DESC LIMIT ?'
    const rows = this.db.prepare(sql)
      .all({ $query: query ?? null }, after, before, ...(task ? [task] : []), PAGE + 1) as Entry[]
    return { messages: rows.slice(0, PAGE).reverse(), more: rows.length > PAGE }
  }

  /**
   * Find the result of a prior write.
   * @param turn - stable write identifier.
   * @returns the committed update if the request already succeeded.
   */
  get(turn: LiveTurn) {
    return this.db.prepare('SELECT * FROM updates WHERE turn = ?').get(turn) as Entry | undefined
  }

  /**
   * Commit explicit progress. A new active update reopens a completed or inactive task.
   * @param update - task, content, attribution and idempotency key.
   * @returns the original sequence on an exact retry, otherwise the new position.
   */
  append({ turn, task, client, text, status }: Update) {
    const prior = this.get(turn)
    if (prior) {
      if (prior.task !== task || prior.client !== client || prior.text !== text || prior.status !== status) {
        throw new LiveError(409, 'This update already has different content')
      }
      return prior.seq
    }
    return Number(this.db.prepare('INSERT INTO updates (turn, task, client, text, time, status) VALUES (?, ?, ?, ?, ?, ?)')
      .run(turn, task, client, text, new Date().toISOString(), status).lastInsertRowid)
  }

  /** Release the database after active requests settle. */
  close() { this.db.close() }
}
