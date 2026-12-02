const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const {
  getAiStatus,
  getConversationHistory,
  clearConversationHistory,
  chatJson,
  chatStream,
} = require('../controllers/aiController');

router.use(requireAuth);

router.get('/status', getAiStatus);
router.get('/history', getConversationHistory);
router.delete('/history', clearConversationHistory);
router.post('/chat', chatJson);
router.post('/stream', chatStream);

module.exports = router;
