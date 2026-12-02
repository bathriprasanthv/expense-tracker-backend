const mysql = require('mysql2');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

// Enable SSL for cloud database connections
const sslConfig = process.env.DB_SSL === 'true'
  ? {
      ca: fs.readFileSync(
        path.join(__dirname, 'certs', 'isrgrootx1.pem')
      ),
      rejectUnauthorized: true
    }
  : undefined;

// Create MySQL connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'digital_asset_tracker',
  ssl: sslConfig,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Enable async/await
const db = pool.promise();

const DB_NAME = process.env.DB_NAME || 'digital_asset_tracker';

async function ensureColumn(tableName, columnName, columnDef) {
  const [cols] = await db.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [DB_NAME, tableName, columnName]
  );
  if (cols.length === 0) {
    await db.execute(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

async function ensureIndex(tableName, indexName, columns) {
  const [idx] = await db.execute(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [DB_NAME, tableName, indexName]
  );
  if (idx.length === 0) {
    await db.execute(`CREATE INDEX ${indexName} ON ${tableName} (${columns})`);
  }
}

// Initialize database tables
db.initDatabase = async () => {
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

  // Safe profile & preference columns on users
  await ensureColumn('users', 'phone', "VARCHAR(30) DEFAULT NULL");
  await ensureColumn('users', 'occupation', "VARCHAR(120) DEFAULT NULL");
  await ensureColumn('users', 'risk_preference', "ENUM('Conservative','Moderate','Aggressive') DEFAULT 'Moderate'");
  await ensureColumn('users', 'investment_horizon', "ENUM('Short-term (< 2 yrs)','Medium-term (2-5 yrs)','Long-term (5+ yrs)') DEFAULT 'Long-term (5+ yrs)'");
  await ensureColumn('users', 'monthly_budget_target', "DECIMAL(14, 2) DEFAULT 0.00");
  await ensureColumn('users', 'emergency_fund_months', "INT DEFAULT 6");
  await ensureColumn('users', 'age', "INT DEFAULT NULL");
  await ensureColumn('users', 'dependents', "INT DEFAULT NULL");
  await ensureColumn('users', 'financial_goals', "VARCHAR(255) DEFAULT ''");
  await ensureColumn('users', 'updated_at', "TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP");

  // 2. Existing Financial Records table (preserved for compatibility)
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
  await ensureColumn('financial_records', 'savings_account_value', 'DECIMAL(12, 2) DEFAULT 0.00');

  // 3. Income Entries
  await db.execute(`
    CREATE TABLE IF NOT EXISTS income_entries (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      source_type ENUM('Monthly Salary','Additional Income','Freelance Income','Business Income','Other Income') NOT NULL DEFAULT 'Monthly Salary',
      source_name VARCHAR(150) DEFAULT '',
      amount DECIMAL(14, 2) NOT NULL,
      entry_date DATE NOT NULL,
      description VARCHAR(255) DEFAULT '',
      is_recurring TINYINT(1) DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureColumn('income_entries', 'source_name', "VARCHAR(150) DEFAULT ''");
  await ensureIndex('income_entries', 'idx_income_user_date', 'user_id, entry_date');

  // 4. Expense Entries
  await db.execute(`
    CREATE TABLE IF NOT EXISTS expense_entries (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      category ENUM('Food','Rent','Transportation','Education','Shopping','Healthcare','Entertainment','Utilities','Other') NOT NULL DEFAULT 'Other',
      amount DECIMAL(14, 2) NOT NULL,
      entry_date DATE NOT NULL,
      description VARCHAR(255) DEFAULT '',
      payment_method ENUM('UPI','Bank Transfer','Credit Card','Debit Card','Cash','Other') NOT NULL DEFAULT 'UPI',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('expense_entries', 'idx_expense_user_date', 'user_id, entry_date');

  // 5. Savings Entries
  await db.execute(`
    CREATE TABLE IF NOT EXISTS savings_entries (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      category ENUM('Monthly Savings','Bank Savings','Savings Account Balance','Emergency Fund','Other Savings') NOT NULL DEFAULT 'Monthly Savings',
      title VARCHAR(150) NOT NULL DEFAULT '',
      amount DECIMAL(14, 2) NOT NULL,
      target_amount DECIMAL(14, 2) DEFAULT 0.00,
      entry_date DATE NOT NULL,
      notes VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('savings_entries', 'idx_savings_user_date', 'user_id, entry_date');

  // 6. Assets (Physical & Financial)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS assets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      asset_class ENUM('Physical','Financial') NOT NULL DEFAULT 'Physical',
      category VARCHAR(80) NOT NULL,
      name VARCHAR(150) NOT NULL,
      current_value DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      purchase_value DECIMAL(14, 2) DEFAULT NULL,
      purchase_date DATE DEFAULT NULL,
      notes TEXT,
      last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('assets', 'idx_assets_user', 'user_id, asset_class');

  // 7. Insurance Policies
  await db.execute(`
    CREATE TABLE IF NOT EXISTS insurance_policies (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      policy_type ENUM('Health Insurance','Term Insurance','Life Insurance','Vehicle Insurance','Other Insurance') NOT NULL DEFAULT 'Health Insurance',
      provider VARCHAR(150) NOT NULL DEFAULT '',
      policy_name VARCHAR(150) NOT NULL,
      policy_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      premium_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      premium_frequency ENUM('Monthly','Quarterly','Yearly') NOT NULL DEFAULT 'Yearly',
      renewal_date DATE DEFAULT NULL,
      policy_status ENUM('Active','Pending Renewal','Expired') NOT NULL DEFAULT 'Active',
      notes VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('insurance_policies', 'idx_insurance_user', 'user_id');

  // 8. Loans & Liabilities
  await db.execute(`
    CREATE TABLE IF NOT EXISTS loans (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      loan_type ENUM('Personal Loan','Home Loan','Vehicle Loan','Education Loan','Credit Card Dues','Other Loan') NOT NULL DEFAULT 'Personal Loan',
      lender VARCHAR(150) NOT NULL DEFAULT '',
      principal_amount DECIMAL(14, 2) DEFAULT 0.00,
      outstanding_balance DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      monthly_emi DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
      interest_rate DECIMAL(6, 2) DEFAULT NULL,
      start_date DATE DEFAULT NULL,
      end_date DATE DEFAULT NULL,
      notes VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureColumn('loans', 'end_date', 'DATE DEFAULT NULL');
  await ensureIndex('loans', 'idx_loans_user', 'user_id');

  // 9. Financial Score History (for historical trend tracking)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS financial_score_history (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      score INT NOT NULL,
      savings_rate DECIMAL(6, 2) DEFAULT 0.00,
      total_assets DECIMAL(14, 2) DEFAULT 0.00,
      total_liabilities DECIMAL(14, 2) DEFAULT 0.00,
      net_worth DECIMAL(14, 2) DEFAULT 0.00,
      recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('financial_score_history', 'idx_score_history_user_date', 'user_id, recorded_at');

  // 10. AI Conversations (user-isolated chat history for Copilot memory)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      role ENUM('user','assistant') NOT NULL,
      content TEXT NOT NULL,
      tools_used JSON DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  await ensureIndex('ai_conversations', 'idx_ai_conv_user_time', 'user_id, created_at');

  console.log('Database connected and tables initialized successfully');
};

module.exports = db;
