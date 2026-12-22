const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config();

const dbPath = process.env.DB_PATH || './data/cbt.sqlite';
const db = new Database(path.resolve(dbPath));
db.pragma('journal_mode = WAL');

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pengajuan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT UNIQUE NOT NULL,
      nama_dosen TEXT NOT NULL,
      mata_kuliah TEXT NOT NULL,
      tanggal_ujian TEXT NOT NULL,
      jam_ujian TEXT NOT NULL,
      jumlah_soal INTEGER DEFAULT 0,
      soal_html_raw TEXT,
      soal_html_clean TEXT,
      status TEXT DEFAULT 'diajukan',
      soal_path TEXT,
      nilai_path TEXT,
      catatan_admin TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // Migrasi: kolom lama bernama nextcloud_* (Nextcloud sudah tidak dipakai) diganti nama netral.
  const legacyRenames = {
    nextcloud_soal_path: 'soal_path',
    nextcloud_nilai_path: 'nilai_path',
    nextcloud_analisis_path: 'analisis_path'
  };
  let cols = db.prepare(`PRAGMA table_info(pengajuan)`).all().map(c => c.name);
  for (const [oldName, newName] of Object.entries(legacyRenames)) {
    if (cols.includes(oldName) && !cols.includes(newName)) {
      db.exec(`ALTER TABLE pengajuan RENAME COLUMN ${oldName} TO ${newName}`);
    }
  }

  // auto-migration guard ala pattern app lain: tambah kolom baru kalau belum ada
  cols = db.prepare(`PRAGMA table_info(pengajuan)`).all().map(c => c.name);
  const wantCols = {
    soal_path: 'TEXT',
    nilai_path: 'TEXT',
    analisis_path: 'TEXT',
    catatan_admin: 'TEXT',
    jenis_ujian: 'TEXT',
    gdrive_soal_link: 'TEXT',
    gdrive_file_id: 'TEXT',
    program_studi: 'TEXT',
    durasi_menit: 'INTEGER',
    jumlah_mahasiswa: 'INTEGER'
  };
  for (const [col, type] of Object.entries(wantCols)) {
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE pengajuan ADD COLUMN ${col} ${type}`);
    }
  }

  // Seed akun admin pertama kalau tabel users masih kosong
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount === 0) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'admin123';
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
      .run(username, hash, 'admin');
    console.log(`[db] Akun admin pertama dibuat: username="${username}" (dari .env ADMIN_USERNAME/ADMIN_PASSWORD)`);
  }
}

migrate();

module.exports = db;
