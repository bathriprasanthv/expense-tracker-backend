-- ============================================================
-- Database Migration Script for Digital Asset Tracker
-- Safe to run multiple times in MySQL Workbench or MySQL CLI
-- ============================================================

CREATE DATABASE IF NOT EXISTS digital_asset_tracker;
USE digital_asset_tracker;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Financial Records Table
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
);

-- 3. Procedure to safely add missing columns if upgrading an older existing table
DROP PROCEDURE IF EXISTS upgrade_financial_records_schema;
DELIMITER //
CREATE PROCEDURE upgrade_financial_records_schema()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'digital_asset_tracker' AND TABLE_NAME = 'financial_records' AND COLUMN_NAME = 'savings_account_value'
  ) THEN
    ALTER TABLE financial_records ADD COLUMN savings_account_value DECIMAL(12, 2) DEFAULT 0.00;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'digital_asset_tracker' AND TABLE_NAME = 'financial_records' AND COLUMN_NAME = 'created_at'
  ) THEN
    ALTER TABLE financial_records ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'digital_asset_tracker' AND TABLE_NAME = 'financial_records' AND COLUMN_NAME = 'updated_at'
  ) THEN
    ALTER TABLE financial_records ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
  END IF;
END //
DELIMITER ;

CALL upgrade_financial_records_schema();
DROP PROCEDURE upgrade_financial_records_schema;

-- 4. Verify the table structures
DESCRIBE users;
DESCRIBE financial_records;
