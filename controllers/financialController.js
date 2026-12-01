const db = require('../db');

// ─── POST: Save new financial record ────────────────────────────────────────
const saveRecord = async (req, res) => {
  try {
    const {
      user_id,
      monthly_salary,
      monthly_expenses,
      monthly_savings,
      gold_value,
      silver_value,
      land_value,
      house_value,
      car_value,
      savings_account_value,
      financial_score,
    } = req.body;

    // Basic validation — user_id is required since column is NOT NULL
    if (!user_id) {
      return res.status(400).json({
        success: false,
        message: 'user_id is required. Please log in first.',
      });
    }

    if (monthly_salary === undefined || monthly_expenses === undefined) {
      return res.status(400).json({
        success: false,
        message: 'monthly_salary and monthly_expenses are required',
      });
    }

    const numSalary = Number(monthly_salary);
    const numExpenses = Number(monthly_expenses);

    if (isNaN(numSalary) || isNaN(numExpenses)) {
      return res.status(400).json({
        success: false,
        message: 'monthly_salary and monthly_expenses must be valid numbers',
      });
    }

    // Verify user exists in database
    const [userRows] = await db.execute('SELECT id FROM users WHERE id = ?', [user_id]);
    if (userRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found. Please log in again.',
      });
    }

    // Explicitly compute monthly savings if not provided or NaN, allowing negative savings
    const calculatedSavings = numSalary - numExpenses;
    const finalSavings = (monthly_savings !== undefined && !isNaN(Number(monthly_savings)))
      ? Number(monthly_savings)
      : calculatedSavings;

    const sql = `
      INSERT INTO financial_records
        (user_id, monthly_salary, monthly_expenses, monthly_savings,
         gold_value, silver_value, land_value, house_value, car_value,
         savings_account_value, financial_score)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      Number(user_id),
      numSalary,
      numExpenses,
      finalSavings,
      Number(gold_value) || 0,
      Number(silver_value) || 0,
      Number(land_value) || 0,
      Number(house_value) || 0,
      Number(car_value) || 0,
      Number(savings_account_value) || 0,
      Number(financial_score) || 0,
    ];

    const [result] = await db.execute(sql, values);

    res.status(201).json({
      success: true,
      message: 'Financial record saved successfully',
      record_id: result.insertId,
    });
  } catch (error) {
    console.error('Error saving record:', error.message);
    res.status(500).json({ success: false, message: 'Server error while saving record' });
  }
};

// ─── GET: Fetch all records for the logged-in user ──────────────────────────
const getRecords = async (req, res) => {
  try {
    const { user_id } = req.query;

    // Ensure users can access only their own records
    if (!user_id) {
      return res.status(400).json({
        success: false,
        message: 'user_id query parameter is required to access records.',
      });
    }

    const sql = 'SELECT * FROM financial_records WHERE user_id = ? ORDER BY created_at DESC';
    const [rows] = await db.execute(sql, [user_id]);

    res.status(200).json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.error('Error fetching records:', error.message);
    res.status(500).json({ success: false, message: 'Server error while fetching records' });
  }
};

// ─── GET: Fetch single record by ID ──────────────────────────────────────────
const getRecordById = async (req, res) => {
  try {
    const { id } = req.params;
    const { user_id } = req.query;

    let sql = 'SELECT * FROM financial_records WHERE id = ?';
    const values = [id];

    if (user_id) {
      sql += ' AND user_id = ?';
      values.push(user_id);
    }

    const [rows] = await db.execute(sql, values);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Record not found' });
    }

    res.status(200).json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error fetching record:', error.message);
    res.status(500).json({ success: false, message: 'Server error while fetching record' });
  }
};

// ─── PUT: Update a record by ID ───────────────────────────────────────────────
const updateRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      user_id,
      monthly_salary,
      monthly_expenses,
      monthly_savings,
      gold_value,
      silver_value,
      land_value,
      house_value,
      car_value,
      savings_account_value,
      financial_score,
    } = req.body;

    const numSalary = Number(monthly_salary);
    const numExpenses = Number(monthly_expenses);
    const calculatedSavings = (!isNaN(numSalary) && !isNaN(numExpenses)) ? (numSalary - numExpenses) : 0;
    const finalSavings = (monthly_savings !== undefined && !isNaN(Number(monthly_savings)))
      ? Number(monthly_savings)
      : calculatedSavings;

    let sql = `
      UPDATE financial_records SET
        monthly_salary = ?, monthly_expenses = ?, monthly_savings = ?,
        gold_value = ?, silver_value = ?, land_value = ?,
        house_value = ?, car_value = ?, savings_account_value = ?, financial_score = ?
      WHERE id = ?
    `;

    const values = [
      isNaN(numSalary) ? 0 : numSalary,
      isNaN(numExpenses) ? 0 : numExpenses,
      finalSavings,
      Number(gold_value) || 0,
      Number(silver_value) || 0,
      Number(land_value) || 0,
      Number(house_value) || 0,
      Number(car_value) || 0,
      Number(savings_account_value) || 0,
      Number(financial_score) || 0,
      id,
    ];

    if (user_id) {
      sql += ' AND user_id = ?';
      values.push(user_id);
    }

    const [result] = await db.execute(sql, values);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Record not found or unauthorized' });
    }

    res.status(200).json({ success: true, message: 'Record updated successfully' });
  } catch (error) {
    console.error('Error updating record:', error.message);
    res.status(500).json({ success: false, message: 'Server error while updating record' });
  }
};

// ─── DELETE: Delete a record by ID ───────────────────────────────────────────
const deleteRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const user_id = req.query.user_id || req.body?.user_id;

    let sql = 'DELETE FROM financial_records WHERE id = ?';
    const values = [id];

    if (user_id) {
      sql += ' AND user_id = ?';
      values.push(user_id);
    }

    const [result] = await db.execute(sql, values);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Record not found or unauthorized' });
    }

    res.status(200).json({ success: true, message: 'Record deleted successfully' });
  } catch (error) {
    console.error('Error deleting record:', error.message);
    res.status(500).json({ success: false, message: 'Server error while deleting record' });
  }
};

module.exports = { saveRecord, getRecords, getRecordById, updateRecord, deleteRecord };
