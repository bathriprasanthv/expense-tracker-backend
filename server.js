const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const db = require('./db');
const { createRateLimiter } = require('./middleware/rateLimit');
const financialRoutes = require('./routes/financialRoutes');
const userRoutes = require('./routes/userRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const aiRoutes = require('./routes/aiRoutes');
const {
  incomeRouter,
  expensesRouter,
  savingsRouter,
  assetsRouter,
  insuranceRouter,
  loansRouter,
} = require('./routes/financeModulesRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://expense-tracker-z140.netlify.app',
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim()) : []),
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.netlify.app')) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS'));
      }
    },
  })
);

app.use(express.json({ limit: '1mb' }));

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many authentication attempts. Please wait a few minutes.',
});
const aiLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 40,
  message: 'Too many AI assistant requests. Please slow down.',
});

// API Routes
app.use('/api/users/login', authLimiter);
app.use('/api/users/register', authLimiter);
app.use('/api/analytics/assistant', aiLimiter);
app.use('/api/ai', aiLimiter, aiRoutes);
app.use('/api/users', userRoutes);
app.use('/api/financial', financialRoutes);
app.use('/api/income', incomeRouter);
app.use('/api/expenses', expensesRouter);
app.use('/api/savings', savingsRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/insurance', insuranceRouter);
app.use('/api/loans', loansRouter);
app.use('/api/analytics', analyticsRoutes);

// Health Check
app.get('/api/health', async (req, res) => {
  try {
    await db.execute('SELECT 1');
    res.json({
      success: true,
      message: 'Backend server and MySQL database are connected and running!',
      database: 'connected',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Backend server is running, but MySQL connection failed',
      database: 'disconnected',
      error: error.message,
    });
  }
});

// 404 fallback for unknown API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ success: false, message: 'Internal server error' });
});

app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  try {
    await db.initDatabase();
    console.log('MySQL database connected and schema initialized successfully');
  } catch (error) {
    console.error('MySQL connection failed:', error.message);
  }
});
