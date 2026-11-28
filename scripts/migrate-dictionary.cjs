const { connect, backup } = require('./dictionary-db.cjs');
async function main() {
  const db = await connect();
  try {
    const [[lock]] = await db.query(
      "SELECT GET_LOCK('acelingua_dictionary_migration', 10) acquired",
    );
    if (!lock.acquired)
      throw new Error('Another dictionary migration is running');
    await backup(db);
    // Explicit additive migration. Existing questions remain active until the importer
    // atomically replaces each ready lesson's active set. No table or row is removed.
    const [columns] = await db.query(
      "SHOW COLUMNS FROM quiz_questions LIKE 'isActive'",
    );
    if (!columns.length)
      await db.query(
        'ALTER TABLE quiz_questions ADD COLUMN isActive BOOLEAN NOT NULL DEFAULT TRUE, ADD INDEX idx_question_active (lessonId,isActive)',
      );
    await db.query(
      'CREATE TABLE IF NOT EXISTS dictionary_migrations (version VARCHAR(100) PRIMARY KEY, appliedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB',
    );
    await db.execute(
      'INSERT IGNORE INTO dictionary_migrations(version) VALUES (?)',
      ['002-active-dictionary-quizzes'],
    );
    console.log(
      'Applied/verified 002-active-dictionary-quizzes. synchronize remains false.',
    );
  } finally {
    await db.query("SELECT RELEASE_LOCK('acelingua_dictionary_migration')");
    await db.end();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
