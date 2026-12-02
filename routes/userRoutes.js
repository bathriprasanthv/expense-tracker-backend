const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getProfile,
  updateProfile,
  changePassword,
} = require('../controllers/userController');
const { requireAuth } = require('../middleware/auth');

// Public auth routes
router.post('/register', register);
router.post('/login', login);

// Protected profile routes
router.get('/profile', requireAuth, getProfile);
router.put('/profile', requireAuth, updateProfile);
router.put('/password', requireAuth, changePassword);

module.exports = router;
