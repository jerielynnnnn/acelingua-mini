const mysql = require('mysql2/promise');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
require('dotenv').config({ quiet: true });
async function connect() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    dateStrings: true,
  });
}
async function backup(db) {
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const tables = {};
  try {
    const [names] = await db.query('SHOW TABLES');
    for (const row of names) {
      const name = Object.values(row)[0];
      const [[schema]] = await db.query(
        `SHOW CREATE TABLE ${mysql.escapeId(name)}`,
      );
      const [rows] = await db.query(`SELECT * FROM ${mysql.escapeId(name)}`);
      tables[name] = { schema: schema['Create Table'], rows };
    }
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
  const directory = path.resolve(__dirname, '../.backups');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(
    directory,
    `dictionary-${new Date().toISOString().replace(/[:.]/g, '-')}.json.gz`,
  );
  const bytes = zlib.gzipSync(
    JSON.stringify({ createdAt: new Date().toISOString(), tables }),
  );
  fs.writeFileSync(file, bytes, { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(
    `${file}.sha256`,
    crypto.createHash('sha256').update(bytes).digest('hex'),
  );
  const verified = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  if (Object.keys(verified.tables).length !== Object.keys(tables).length)
    throw new Error('Backup verification failed');
  console.log('Verified database backup:', path.relative(process.cwd(), file));
  return file;
}
module.exports = { connect, backup };
