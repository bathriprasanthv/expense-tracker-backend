const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken } = require('../middleware/auth');

const USER_PUBLIC_FIELDS =
  'id, name, email, phone, occupation, age, dependents, financial_goals, risk_preference, investment_horizon, monthly_budget_target, emergency_fund_months, created_at';

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    occupation: row.occupation || '',
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    dependents: row.dependents !== null && row.dependents !== undefined ? Number(row.dependents) : null,
    financial_goals: row.financial_goals || '',
    risk_preference: row.risk_preference || 'Moderate',
    investment_horizon: row.investment_horizon || 'Long-term (5+ yrs)',
    monthly_budget_target: Number(row.monthly_budget_target) || 0,
    emergency_fund_months: Number(row.emergency_fund_months) || 6,
    created_at: row.created_at,
  };
}

// ─── POST /api/users/register ─────────────────────────────────────────────────
const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'name, email and password are required' });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (trimmedName.length < 2) {
      return res.status(400).json({ success: false, message: 'Name must be at least 2 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return res.status(400).json({ success: false, message: 'Valid email address is required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [trimmedEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'Email already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.execute(
      'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
      [trimmedName, trimmedEmail, hashedPassword]
    );

    const [rows] = await db.execute(`SELECT ${USER_PUBLIC_FIELDS} FROM users WHERE id = ?`, [result.insertId]);
    const user = sanitizeUser(rows[0]);
    const token = signToken({ id: user.id, email: user.email, name: user.name });

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user,
    });
  } catch (error) {
    console.error('Register error:', error.message);
    res.status(500).json({ success: false, message: 'Server error during registration' });
  }
};

// ─── POST /api/users/login ────────────────────────────────────────────────────
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'email and password are required' });
    }

    const trimmedEmail = email.trim().toLowerCase();

    const [rows] = await db.execute(
      `SELECT ${USER_PUBLIC_FIELDS}, password FROM users WHERE email = ?`,
      [trimmedEmail]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const row = rows[0];

    let isMatch = await bcrypt.compare(password, row.password);

    // Fallback: If legacy account was stored in plaintext, authenticate and auto-upgrade to hash
    if (!isMatch && row.password === password) {
      isMatch = true;
      const upgradedHash = await bcrypt.hash(password, 10);
      await db.execute('UPDATE users SET password = ? WHERE id = ?', [upgradedHash, row.id]);
    }

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const user = sanitizeUser(row);
    const token = signToken({ id: user.id, email: user.email, name: user.name });

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user,
    });
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({ success: false, message: 'Server error during login' });
  }
};

// ─── GET /api/users/profile ───────────────────────────────────────────────────
const getProfile = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT ${USER_PUBLIC_FIELDS} FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, user: sanitizeUser(rows[0]) });
  } catch (error) {
    console.error('Get profile error:', error.message);
    res.status(500).json({ success: false, message: 'Server error while fetching profile' });
  }
};

// ─── PUT /api/users/profile ───────────────────────────────────────────────────
const updateProfile = async (req, res) => {
  try {
    const {
      name,
      phone,
      occupation,
      age,
      dependents,
      financial_goals,
      risk_preference,
      investment_horizon,
      monthly_budget_target,
      emergency_fund_months,
    } = req.body;

    const validRisks = ['Conservative', 'Moderate', 'Aggressive'];
    const validHorizons = ['Short-term (< 2 yrs)', 'Medium-term (2-5 yrs)', 'Long-term (5+ yrs)'];

    if (name !== undefined && String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Name must be at least 2 characters' });
    }
    if (risk_preference && !validRisks.includes(risk_preference)) {
      return res.status(400).json({ success: false, message: 'Invalid risk_preference' });
    }
    if (investment_horizon && !validHorizons.includes(investment_horizon)) {
      return res.status(400).json({ success: false, message: 'Invalid investment_horizon' });
    }

    const budgetTarget = Number(monthly_budget_target);
    const efMonths = Number(emergency_fund_months);
    const parsedAge = age !== undefined && age !== '' && age !== null ? Number(age) : null;
    const parsedDependents = dependents !== undefined && dependents !== '' && dependents !== null ? Number(dependents) : null;

    await db.execute(
      `UPDATE users SET
        name = COALESCE(?, name),
        phone = COALESCE(?, phone),
        occupation = COALESCE(?, occupation),
        age = COALESCE(?, age),
        dependents = COALESCE(?, dependents),
        financial_goals = COALESCE(?, financial_goals),
        risk_preference = COALESCE(?, risk_preference),
        investment_horizon = COALESCE(?, investment_horizon),
        monthly_budget_target = COALESCE(?, monthly_budget_target),
        emergency_fund_months = COALESCE(?, emergency_fund_months)
      WHERE id = ?`,
      [
        name !== undefined ? String(name).trim() : null,
        phone !== undefined ? String(phone).trim() : null,
        occupation !== undefined ? String(occupation).trim() : null,
        parsedAge !== null && !isNaN(parsedAge) && parsedAge >= 18 && parsedAge <= 110 ? Math.round(parsedAge) : null,
        parsedDependents !== null && !isNaN(parsedDependents) && parsedDependents >= 0 && parsedDependents <= 20 ? Math.round(parsedDependents) : null,
        financial_goals !== undefined ? String(financial_goals).trim().slice(0, 255) : null,
        risk_preference || null,
        investment_horizon || null,
        !isNaN(budgetTarget) && budgetTarget >= 0 ? budgetTarget : null,
        !isNaN(efMonths) && efMonths >= 1 && efMonths <= 36 ? Math.round(efMonths) : null,
        req.user.id,
      ]
    );

    const [rows] = await db.execute(
      `SELECT ${USER_PUBLIC_FIELDS} FROM users WHERE id = ?`,
      [req.user.id]
    );

    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: sanitizeUser(rows[0]),
    });
  } catch (error) {
    console.error('Update profile error:', error.message);
    res.status(500).json({ success: false, message: 'Server error while updating profile' });
  }
};

// ─── PUT /api/users/password ──────────────────────────────────────────────────
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new passwords are required' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const [rows] = await db.execute('SELECT password FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, req.user.id]);

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error.message);
    res.status(500).json({ success: false, message: 'Server error while changing password' });
  }
};

module.exports = { register, login, getProfile, updateProfile, changePassword };
