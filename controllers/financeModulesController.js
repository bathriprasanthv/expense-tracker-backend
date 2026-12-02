const db = require('../db');

const isValidDate = (val) => /^\d{4}-\d{2}-\d{2}$/.test(String(val || '').slice(0, 10));
const toDateStr = (val) => (val ? String(val).slice(0, 10) : null);

const MODULES = {
  income: {
    table: 'income_entries',
    dateCol: 'entry_date',
    orderBy: 'entry_date DESC, id DESC',
    fields: [
      { name: 'source_type', required: true, enum: ['Monthly Salary', 'Additional Income', 'Freelance Income', 'Business Income', 'Other Income'] },
      { name: 'source_name', type: 'string', default: '' },
      { name: 'amount', required: true, type: 'positiveNumber' },
      { name: 'entry_date', required: true, type: 'date' },
      { name: 'description', type: 'string', default: '' },
      { name: 'is_recurring', type: 'boolean', default: 0 },
    ],
  },
  expenses: {
    table: 'expense_entries',
    dateCol: 'entry_date',
    orderBy: 'entry_date DESC, id DESC',
    fields: [
      { name: 'category', required: true, enum: ['Food', 'Rent', 'Transportation', 'Education', 'Shopping', 'Healthcare', 'Entertainment', 'Utilities', 'Other'] },
      { name: 'amount', required: true, type: 'positiveNumber' },
      { name: 'entry_date', required: true, type: 'date' },
      { name: 'description', type: 'string', default: '' },
      { name: 'payment_method', required: true, enum: ['UPI', 'Bank Transfer', 'Credit Card', 'Debit Card', 'Cash', 'Other'] },
    ],
  },
  savings: {
    table: 'savings_entries',
    dateCol: 'entry_date',
    orderBy: 'entry_date DESC, id DESC',
    fields: [
      { name: 'category', required: true, enum: ['Monthly Savings', 'Bank Savings', 'Savings Account Balance', 'Emergency Fund', 'Other Savings'] },
      { name: 'title', required: true, type: 'nonEmptyString' },
      { name: 'amount', required: true, type: 'nonNegativeNumber' },
      { name: 'target_amount', type: 'nonNegativeNumber', default: 0 },
      { name: 'entry_date', required: true, type: 'date' },
      { name: 'notes', type: 'string', default: '' },
    ],
  },
  assets: {
    table: 'assets',
    dateCol: null,
    orderBy: 'last_updated DESC, id DESC',
    fields: [
      { name: 'asset_class', required: true, enum: ['Physical', 'Financial'] },
      { name: 'category', required: true, type: 'nonEmptyString' },
      { name: 'name', required: true, type: 'nonEmptyString' },
      { name: 'current_value', required: true, type: 'nonNegativeNumber' },
      { name: 'purchase_value', type: 'nullableNonNegativeNumber', default: null },
      { name: 'purchase_date', type: 'nullableDate', default: null },
      { name: 'notes', type: 'string', default: '' },
    ],
  },
  insurance: {
    table: 'insurance_policies',
    dateCol: null,
    orderBy: 'renewal_date ASC, id DESC',
    fields: [
      { name: 'policy_type', required: true, enum: ['Health Insurance', 'Term Insurance', 'Life Insurance', 'Vehicle Insurance', 'Other Insurance'] },
      { name: 'provider', type: 'string', default: '' },
      { name: 'policy_name', required: true, type: 'nonEmptyString' },
      { name: 'policy_amount', required: true, type: 'nonNegativeNumber' },
      { name: 'premium_amount', required: true, type: 'nonNegativeNumber' },
      { name: 'premium_frequency', enum: ['Monthly', 'Quarterly', 'Yearly'], default: 'Yearly' },
      { name: 'renewal_date', type: 'nullableDate', default: null },
      { name: 'policy_status', enum: ['Active', 'Pending Renewal', 'Expired'], default: 'Active' },
      { name: 'notes', type: 'string', default: '' },
    ],
  },
  loans: {
    table: 'loans',
    dateCol: null,
    orderBy: 'outstanding_balance DESC, id DESC',
    fields: [
      { name: 'loan_type', required: true, enum: ['Personal Loan', 'Home Loan', 'Vehicle Loan', 'Education Loan', 'Credit Card Dues', 'Other Loan'] },
      { name: 'lender', type: 'string', default: '' },
      { name: 'principal_amount', type: 'nonNegativeNumber', default: 0 },
      { name: 'outstanding_balance', required: true, type: 'nonNegativeNumber' },
      { name: 'monthly_emi', required: true, type: 'nonNegativeNumber' },
      { name: 'interest_rate', type: 'nullableNonNegativeNumber', default: null },
      { name: 'start_date', type: 'nullableDate', default: null },
      { name: 'end_date', type: 'nullableDate', default: null },
      { name: 'notes', type: 'string', default: '' },
    ],
  },
};

function validatePayload(moduleKey, body) {
  const config = MODULES[moduleKey];
  const parsed = {};

  for (const field of config.fields) {
    const raw = body[field.name];

    if (field.required && (raw === undefined || raw === null || raw === '')) {
      return { error: `${field.name.replace(/_/g, ' ')} is required` };
    }

    if (field.enum) {
      const val = raw !== undefined && raw !== '' ? raw : field.default;
      if (!field.enum.includes(val)) {
        return { error: `Invalid ${field.name}: must be one of ${field.enum.join(', ')}` };
      }
      parsed[field.name] = val;
      continue;
    }

    if (field.type === 'positiveNumber') {
      const num = Number(raw);
      if (isNaN(num) || num <= 0) {
        return { error: `${field.name.replace(/_/g, ' ')} must be a positive number` };
      }
      parsed[field.name] = num;
    } else if (field.type === 'nonNegativeNumber') {
      const num = raw === undefined || raw === '' ? (field.default ?? 0) : Number(raw);
      if (isNaN(num) || num < 0) {
        return { error: `${field.name.replace(/_/g, ' ')} must be a non-negative number` };
      }
      parsed[field.name] = num;
    } else if (field.type === 'nullableNonNegativeNumber') {
      if (raw === undefined || raw === null || raw === '') {
        parsed[field.name] = null;
      } else {
        const num = Number(raw);
        if (isNaN(num) || num < 0) {
          return { error: `${field.name.replace(/_/g, ' ')} must be a non-negative number` };
        }
        parsed[field.name] = num;
      }
    } else if (field.type === 'date') {
      if (!isValidDate(raw)) {
        return { error: `${field.name.replace(/_/g, ' ')} must be a valid YYYY-MM-DD date` };
      }
      parsed[field.name] = toDateStr(raw);
    } else if (field.type === 'nullableDate') {
      if (raw === undefined || raw === null || raw === '') {
        parsed[field.name] = null;
      } else if (!isValidDate(raw)) {
        return { error: `${field.name.replace(/_/g, ' ')} must be a valid YYYY-MM-DD date` };
      } else {
        parsed[field.name] = toDateStr(raw);
      }
    } else if (field.type === 'nonEmptyString') {
      const str = String(raw || '').trim();
      if (!str) {
        return { error: `${field.name.replace(/_/g, ' ')} is required` };
      }
      parsed[field.name] = str;
    } else if (field.type === 'boolean') {
      parsed[field.name] = raw ? 1 : 0;
    } else {
      parsed[field.name] = raw !== undefined && raw !== null ? String(raw).trim() : (field.default ?? '');
    }
  }

  return { parsed };
}

function createModuleHandlers(moduleKey) {
  const config = MODULES[moduleKey];

  const list = async (req, res) => {
    try {
      const userId = req.user.id;
      const { startDate, endDate, page, limit } = req.query;
      let sql = `SELECT * FROM ${config.table} WHERE user_id = ?`;
      const params = [userId];

      if (config.dateCol && startDate && isValidDate(startDate)) {
        sql += ` AND ${config.dateCol} >= ?`;
        params.push(toDateStr(startDate));
      }
      if (config.dateCol && endDate && isValidDate(endDate)) {
        sql += ` AND ${config.dateCol} <= ?`;
        params.push(toDateStr(endDate));
      }

      sql += ` ORDER BY ${config.orderBy}`;

      if (limit !== undefined) {
        const parsedLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 50));
        const parsedPage = Math.max(1, parseInt(page, 10) || 1);
        const offset = (parsedPage - 1) * parsedLimit;
        sql += ` LIMIT ${parsedLimit} OFFSET ${offset}`;
      }

      const [rows] = await db.execute(sql, params);
      res.json({ success: true, count: rows.length, data: rows });
    } catch (error) {
      console.error(`List ${moduleKey} error:`, error.message);
      res.status(500).json({ success: false, message: `Failed to fetch ${moduleKey}` });
    }
  };

  const create = async (req, res) => {
    try {
      const { parsed, error } = validatePayload(moduleKey, req.body);
      if (error) {
        return res.status(400).json({ success: false, message: error });
      }

      const cols = ['user_id', ...config.fields.map((f) => f.name)];
      const placeholders = cols.map(() => '?').join(', ');
      const values = [req.user.id, ...config.fields.map((f) => parsed[f.name])];

      const [result] = await db.execute(
        `INSERT INTO ${config.table} (${cols.join(', ')}) VALUES (${placeholders})`,
        values
      );

      const [rows] = await db.execute(
        `SELECT * FROM ${config.table} WHERE id = ? AND user_id = ?`,
        [result.insertId, req.user.id]
      );

      res.status(201).json({
        success: true,
        message: `${moduleKey} record added successfully`,
        data: rows[0],
      });
    } catch (error) {
      console.error(`Create ${moduleKey} error:`, error.message);
      res.status(500).json({ success: false, message: `Failed to save ${moduleKey}` });
    }
  };

  const update = async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ success: false, message: 'Invalid record ID' });
      }
      const { parsed, error } = validatePayload(moduleKey, req.body);
      if (error) {
        return res.status(400).json({ success: false, message: error });
      }

      const setClause = config.fields.map((f) => `${f.name} = ?`).join(', ');
      const values = [...config.fields.map((f) => parsed[f.name]), id, req.user.id];

      const [result] = await db.execute(
        `UPDATE ${config.table} SET ${setClause} WHERE id = ? AND user_id = ?`,
        values
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'Record not found or unauthorized' });
      }

      const [rows] = await db.execute(
        `SELECT * FROM ${config.table} WHERE id = ? AND user_id = ?`,
        [id, req.user.id]
      );

      res.json({
        success: true,
        message: `${moduleKey} record updated successfully`,
        data: rows[0],
      });
    } catch (error) {
      console.error(`Update ${moduleKey} error:`, error.message);
      res.status(500).json({ success: false, message: `Failed to update ${moduleKey}` });
    }
  };

  const remove = async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ success: false, message: 'Invalid record ID' });
      }
      const [result] = await db.execute(
        `DELETE FROM ${config.table} WHERE id = ? AND user_id = ?`,
        [id, req.user.id]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'Record not found or unauthorized' });
      }

      res.json({ success: true, message: `${moduleKey} record deleted successfully` });
    } catch (error) {
      console.error(`Delete ${moduleKey} error:`, error.message);
      res.status(500).json({ success: false, message: `Failed to delete ${moduleKey}` });
    }
  };

  return { list, create, update, remove };
}

module.exports = {
  income: createModuleHandlers('income'),
  expenses: createModuleHandlers('expenses'),
  savings: createModuleHandlers('savings'),
  assets: createModuleHandlers('assets'),
  insurance: createModuleHandlers('insurance'),
  loans: createModuleHandlers('loans'),
};
