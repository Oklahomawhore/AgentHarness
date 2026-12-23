/** One shared log. Task previews come from committed notes, access positions belong to each window. */
import { DatabaseSync } from 'node:sqlite'
import { LiveError, type Entry, type Request, type WindowKey } from './protocol.ts'

type Stored = Entry & { window: WindowKey | null }
type Contribution = Omit<Stored, 'seq' | 'time'>
type Preview = { task: string; seq: number; client: string; preview: string }
const SCHEMA_VERSION = 3
const fields = 'seq, turn, task, client, role, text, time'
const preview = 'task, seq, client, substr(text, 1, 120) AS preview'
const PAGE = 50

/** Each append commits independently, including the prompt of a client that later runs out of quota. */
export class History {
  private readonly db: DatabaseSync

  constructor(filename: string, private readonly contextChars: number) {
    this.db = new DatabaseSync(filename)
    try {
      const version = this.db.prepare('PRAGMA user_version').get()?.user_version
      if (version !== 0 && version !== 2 && version !== SCHEMA_VERSION) throw new Error('Unsupported Live database version')
      // SQLite lower() folds ASCII only. Keep exact task identity independent of substring search.
      this.db.function('fold', { deterministic: true }, value => String(value ?? '').normalize().toLowerCase())
      this.db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS messages (
          seq INTEGER PRIMARY KEY, turn TEXT NOT NULL, task TEXT, client TEXT NOT NULL, window TEXT,
          role TEXT CHECK(role IN ('user', 'assistant', 'message')) NOT NULL, text TEXT NOT NULL,
          time TEXT NOT NULL, UNIQUE(turn, role), CHECK(task IS NULL OR role = 'message')
        ) STRICT;
        CREATE INDEX IF NOT EXISTS by_task ON messages(task, seq) WHERE task IS NOT NULL;
        CREATE INDEX IF NOT EXISTS by_window ON messages(window, role, seq);
        CREATE TABLE IF NOT EXISTS task_access (
          window TEXT NOT NULL, task TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(window, task)
        ) STRICT;
        PRAGMA user_version = ${SCHEMA_VERSION};
      `)
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  /**
   * Page the latest note per distinct name. Moving the cursor never revives older notes.
   * @param input - literal name fragment and exclusive upper bound on each task's latest sequence.
   * @returns the global sequence, one page newest first and whether older matches remain.
   */
  list({ query, before = Number.MAX_SAFE_INTEGER }: Pick<Extract<Request, { op: 'list' }>, 'query' | 'before'> = {}) {
    const latest = this.db.prepare('SELECT coalesce(max(seq), 0) AS seq FROM messages').get()
    const tasks = this.db.prepare(`
      SELECT ${preview}, time FROM messages
      WHERE seq IN (SELECT max(seq) FROM messages WHERE task IS NOT NULL GROUP BY task)
        AND seq < ? AND ($query IS NULL OR instr(fold(task), fold($query)))
      ORDER BY seq DESC LIMIT ?
    `).all({ $query: query ?? null }, before, PAGE + 1) as Array<Preview & { time: string }>
    const more = tasks.length > PAGE
    if (more) tasks.pop()
    return { latest: Number(latest?.seq), tasks, more }
  }

  /**
   * Read the newest page in an exclusive range. Only an explicit named read records task access.
   * @param input - optional exact task, text or name fragment, prompt sequence and sequence bounds.
   * @returns messages in ascending order and whether older matches remain.
   */
  read({ task, query, session, before = Number.MAX_SAFE_INTEGER, after = 0 }: Extract<Request, { op: 'read' }>) {
    const sql = `SELECT ${fields} FROM messages WHERE seq > ? AND seq < ?` +
      (task ? ' AND task = ?' : '') +
      ' AND ($query IS NULL OR instr(fold(text), fold($query)) OR instr(fold(task), fold($query))) ORDER BY seq DESC LIMIT ?'
    const rows = this.db.prepare(sql)
      .all({ $query: query ?? null }, after, before, ...(task ? [task] : []), PAGE + 1) as unknown as Entry[]
    if (rows[0]) this.touch(session, task, rows[0].seq)
    const more = rows.length > PAGE
    if (more) rows.pop()
    return { messages: rows.reverse(), more }
  }

  /**
   * Remember the highest note sequence this window read or wrote for a task.
   * @param session - a prompt sequence for this window. Unknown or unscoped prompts have no effect.
   * @param task - explicit note name, absent for ordinary conversation.
   * @param seq - latest note in the result or the committed write.
   */
  touch(session: number | undefined, task: string | undefined, seq: number): void {
    if (!session || !task) return
    this.db.prepare(`
      INSERT INTO task_access(window, task, seen)
      SELECT window, ?, ? FROM messages WHERE seq = ? AND role = 'user' AND window IS NOT NULL
      ON CONFLICT(window, task) DO UPDATE SET seen = max(seen, excluded.seen)
    `).run(task, seq, session)
  }

  /**
   * Find a window's last read position.
   * @param window - stable session digest.
   * @param before - exclusive upper bound, usually the new prompt's sequence number.
   * @returns the preceding prompt's turn and position, if one exists.
   */
  previous(window: WindowKey, before = Number.MAX_SAFE_INTEGER) {
    return this.db.prepare('SELECT turn, seq FROM messages WHERE window = ? AND role = ? AND seq < ? ORDER BY seq DESC LIMIT 1')
      .get(window, 'user', before) as Pick<Entry, 'seq' | 'turn'> | undefined
  }

  /**
   * Find a contribution independently of completion order.
   * @param turn - sender's stable key.
   * @param role - distinguishes a prompt from its answer or a standalone message.
   * @returns the matching stored row, if committed.
   */
  get(turn: Entry['turn'], role: Entry['role']) {
    return this.db.prepare('SELECT * FROM messages WHERE turn = ? AND role = ?').get(turn, role) as Stored | undefined
  }

  /**
   * Commit one message. A retry with different text, attribution or task fails.
   * @param contribution - public text and private correlation fields.
   * @returns the original sequence number on an exact retry, otherwise the new position.
   */
  append({ turn, task, client, window, role, text }: Contribution) {
    const prior = this.get(turn, role)
    if (prior) {
      if (prior.task !== task || prior.client !== client || prior.text !== text || prior.window !== window) {
        throw new LiveError(409, 'This message already has different content')
      }
      return prior.seq
    }
    return Number(this.db.prepare(`INSERT INTO messages (turn, task, client, window, role, text, time)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(turn, task, client, window, role, text, new Date().toISOString()).lastInsertRowid)
  }

  // Prompt retries must never see a later note, even if it is now the latest for the same name.
  private discover(before: number, after: number, window?: WindowKey) {
    const rows = this.db.prepare(`
      WITH candidates AS (
        SELECT ${preview}, instr((SELECT text FROM messages WHERE seq = $before), task) > 0 AS mentioned
        FROM messages WHERE seq IN (
          SELECT max(seq) FROM messages WHERE task IS NOT NULL AND seq < $before GROUP BY task
        )
      )
      SELECT task, seq, client, preview, seen FROM candidates
      LEFT JOIN (SELECT task, seen FROM task_access WHERE window = $window AND seen < $before) USING(task)
      WHERE mentioned OR $after = 0 OR (seq > $after AND (seen IS NULL OR seq > seen))
      ORDER BY mentioned DESC, seen IS NOT NULL DESC, seq DESC LIMIT ?
    `).all({ $before: before, $after: after, $window: window ?? null }, PAGE + 1) as Array<Preview & { seen: number | null }>
    const tasks: Array<Preview & { seen?: number }> = []
    let used = 0
    // Cap the directory at one fifth of the text budget so a busy board cannot crowd out public turns.
    for (const { seen, ...item } of rows) {
      const hint = seen === null ? item : { ...item, seen }
      const size = JSON.stringify(hint).length + (tasks.length ? 1 : 2)
      if (tasks.length === PAGE || used + size > this.contextChars / 5) break
      used += size
      tasks.push(hint)
    }
    return { tasks, used, omitted: tasks.length < rows.length }
  }

  /**
   * Include named notes as previews only. Public turns and untagged messages share the remaining budget.
   * @param before - exclude the current prompt and all later rows.
   * @param window - exclude this window and rows through its preceding prompt. Omit for phone chat.
   * @param reader - window whose recently accessed tasks to prioritize, including on a stateless phone turn.
   * @returns named matches, changes to previously accessed tasks, other recent tasks, messages in
   * chronological order and whether any eligible content was omitted.
   */
  context(before: number, window?: WindowKey, reader = window) {
    const after = window ? this.previous(window, before)?.seq ?? 0 : 0
    const { tasks, used, omitted } = this.discover(before, after, reader)
    const source = this.db.prepare(`SELECT seq, client, task, role, text FROM messages
      WHERE task IS NULL AND seq > ? AND seq < ? AND (? IS NULL OR window IS NOT ?) ORDER BY seq DESC LIMIT ?`)
      .all(after, before, window ?? null, window ?? null, PAGE + 1) as Array<Pick<Entry, 'seq' | 'client' | 'task' | 'role' | 'text'>>
    const messages: typeof source = []
    let remaining = this.contextChars - used
    let truncated = omitted
    for (const item of source) {
      if (messages.length === PAGE || remaining <= 0) { truncated = true; break }
      if (item.text.length > remaining) {
        truncated = true
        item.text = item.text.slice(-remaining).replace(/^[\uDC00-\uDFFF]/, '')
      }
      messages.unshift(item)
      remaining -= item.text.length
    }
    return { messages, tasks, truncated }
  }

  /** Release the database after active requests settle. */
  close() { this.db.close() }
}
