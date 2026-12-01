const mysql = require('mysql2');
require('dotenv').config();

// Create a connection pool (better than single connection - handles multiple requests)
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'digital_asset_tracker',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Convert pool to use promises so we can use async/await
const db = pool.promise();

// Schema initialization helper - ensures tables and columns exist without data loss
db.initDatabase = async () => {
  // Test connection
  await db.execute('SELECT 1');

  // 1. Users table
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 2. Financial records table
  await db.execute(`
    CREATE TABLE IF NOT EXISTS financial_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      monthly_salary DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      monthly_expenses DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      monthly_savings DECIMAL(12, 2) DEFAULT 0.00,
      gold_value DECIMAL(12, 2) DEFAULT 0.00,
      silver_value DECIMAL(12, 2) DEFAULT 0.00,
      land_value DECIMAL(12, 2) DEFAULT 0.00,
      house_value DECIMAL(12, 2) DEFAULT 0.00,
      car_value DECIMAL(12, 2) DEFAULT 0.00,
      savings_account_value DECIMAL(12, 2) DEFAULT 0.00,
      financial_score INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Safe check for missing columns if table already existed previously
  try {
    const [cols] = await db.execute(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'financial_records' AND COLUMN_NAME = 'savings_account_value'
    `, [process.env.DB_NAME || 'digital_asset_tracker']);

    if (cols.length === 0) {
      await db.execute(`
        ALTER TABLE financial_records
        ADD COLUMN savings_account_value DECIMAL(12, 2) DEFAULT 0.00
      `);
    }
  } catch (e) {
    console.warn('Note on schema column check:', e.message);
  }
};

module.exports = db;
