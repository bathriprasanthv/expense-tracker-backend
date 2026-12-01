
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const db = require('./db');
const financialRoutes = require('./routes/financialRoutes');
const userRoutes = require('./routes/userRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Allow local React and deployed Netlify frontend
app.use(cors({
  origin: [
    'http://localhost:3000',
    'https://expense-tracker-z140.netlify.app'
  ]
}));

// Middleware
app.use(express.json());

// API Routes
app.use('/api/users', userRoutes);
app.use('/api/financial', financialRoutes);

// Health Check
app.get('/api/health', async (req, res) => {
  try {
    await db.execute('SELECT 1');

    res.json({
      success: true,
      message: 'Backend server and MySQL database are connected and running!',
      database: 'connected'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Backend server is running, but MySQL connection failed',
      database: 'disconnected',
      error: error.message
    });
  }
});

// Start Server
app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);

  try {
    await db.initDatabase();
    console.log('MySQL database connected and schema initialized successfully');
  } catch (error) {
    console.error('MySQL connection failed:', error.message);
  }
});
