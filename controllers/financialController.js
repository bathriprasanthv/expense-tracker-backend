const db = require('../db');

// ─── POST: Save new financial snapshot record ─────────────────────────────────
const saveRecord = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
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

    if (monthly_salary === undefined || monthly_expenses === undefined) {
      return res.status(400).json({
        success: false,
        message: 'monthly_salary and monthly_expenses are required',
      });
    }

    const numSalary = Number(monthly_salary);
    const numExpenses = Number(monthly_expenses);

    if (isNaN(numSalary) || isNaN(numExpenses) || numSalary < 0 || numExpenses < 0) {
      return res.status(400).json({
        success: false,
        message: 'monthly_salary and monthly_expenses must be valid non-negative numbers',
      });
    }

    const calculatedSavings = numSalary - numExpenses;
    const finalSavings =
      monthly_savings !== undefined && !isNaN(Number(monthly_savings))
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
      userId,
      numSalary,
      numExpenses,
      finalSavings,
      Math.max(0, Number(gold_value) || 0),
      Math.max(0, Number(silver_value) || 0),
      Math.max(0, Number(land_value) || 0),
      Math.max(0, Number(house_value) || 0),
      Math.max(0, Number(car_value) || 0),
      Math.max(0, Number(savings_account_value) || 0),
      Math.min(100, Math.max(0, Number(financial_score) || 0)),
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

// ─── GET: Fetch all records for the authenticated user ────────────────────────
const getRecords = async (req, res) => {
  try {
    const userId = req.user.id;
    const [rows] = await db.execute(
      'SELECT * FROM financial_records WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );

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

// ─── GET: Fetch single record by ID (scoped to authenticated user) ────────────
const getRecordById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const [rows] = await db.execute(
      'SELECT * FROM financial_records WHERE id = ? AND user_id = ?',
      [id, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Record not found' });
    }

    res.status(200).json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error fetching record:', error.message);
    res.status(500).json({ success: false, message: 'Server error while fetching record' });
  }
};

// ─── PUT: Update a record by ID (scoped to authenticated user) ────────────────
const updateRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const {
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
    if (isNaN(numSalary) || isNaN(numExpenses) || numSalary < 0 || numExpenses < 0) {
      return res.status(400).json({
        success: false,
        message: 'monthly_salary and monthly_expenses must be valid non-negative numbers',
      });
    }

    const calculatedSavings = numSalary - numExpenses;
    const finalSavings =
      monthly_savings !== undefined && !isNaN(Number(monthly_savings))
        ? Number(monthly_savings)
        : calculatedSavings;

    const sql = `
      UPDATE financial_records SET
        monthly_salary = ?, monthly_expenses = ?, monthly_savings = ?,
        gold_value = ?, silver_value = ?, land_value = ?,
        house_value = ?, car_value = ?, savings_account_value = ?, financial_score = ?
      WHERE id = ? AND user_id = ?
    `;

    const values = [
      numSalary,
      numExpenses,
      finalSavings,
      Math.max(0, Number(gold_value) || 0),
      Math.max(0, Number(silver_value) || 0),
      Math.max(0, Number(land_value) || 0),
      Math.max(0, Number(house_value) || 0),
      Math.max(0, Number(car_value) || 0),
      Math.max(0, Number(savings_account_value) || 0),
      Math.min(100, Math.max(0, Number(financial_score) || 0)),
      id,
      userId,
    ];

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

// ─── DELETE: Delete a record by ID (scoped to authenticated user) ─────────────
const deleteRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const [result] = await db.execute(
      'DELETE FROM financial_records WHERE id = ? AND user_id = ?',
      [id, userId]
    );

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
