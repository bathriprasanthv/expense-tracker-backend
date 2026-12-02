const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getAnalyticsSummary, askFinancialAssistant } = require('../controllers/analyticsController');

router.use(requireAuth);

router.get('/summary', getAnalyticsSummary);
router.post('/assistant', askFinancialAssistant);

module.exports = router;
