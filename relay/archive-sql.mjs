/* Shared SQL archive storage: all tables scoped to project even inside a per-project DO. */
export const ARCHIVE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS relay_archive (project TEXT NOT NULL,batch_id TEXT NOT NULL,body TEXT NOT NULL,summary TEXT NOT NULL,PRIMARY KEY(project,batch_id))',
  'CREATE TABLE IF NOT EXISTS relay_archive_task (project TEXT NOT NULL,task_id TEXT NOT NULL,batch_id TEXT NOT NULL,PRIMARY KEY(project,task_id))',
  'CREATE TABLE IF NOT EXISTS relay_archive_receipt (project TEXT NOT NULL,actor TEXT NOT NULL,request_id TEXT NOT NULL,batch_id TEXT NOT NULL,PRIMARY KEY(project,actor,request_id))',
];
export function archiveBackend(project, query, write) {
  return {
    listArchives: () => query('SELECT summary FROM relay_archive WHERE project=? ORDER BY batch_id',project).map(row=>JSON.parse(row.summary)),
    getArchive: id => {
      const row=query('SELECT body FROM relay_archive WHERE project=? AND batch_id=?',project,id)[0];
      return row ? JSON.parse(row.body) : null;
    },
    hasTask: id => query('SELECT 1 FROM relay_archive_task WHERE project=? AND task_id=?',project,id).length>0,
    hasReceipt: (actor,id) => query('SELECT 1 FROM relay_archive_receipt WHERE project=? AND actor=? AND request_id=?',project,actor,id).length>0,
    insertArchive: (batch,raw,summary) => {
      write('INSERT INTO relay_archive(project,batch_id,body,summary) VALUES(?,?,?,?)',project,batch.batchId,raw,JSON.stringify(summary));
      for(const id of batch.taskIds) write('INSERT INTO relay_archive_task(project,task_id,batch_id) VALUES(?,?,?)',project,id,batch.batchId);
      for(const r of batch.receipts) write('INSERT INTO relay_archive_receipt(project,actor,request_id,batch_id) VALUES(?,?,?,?)',project,r.actor,r.requestId,batch.batchId);
    },
  };
}
