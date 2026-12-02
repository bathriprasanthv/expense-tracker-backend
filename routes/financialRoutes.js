const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const {
  saveRecord,
  getRecords,
  getRecordById,
  updateRecord,
  deleteRecord,
} = require('../controllers/financialController');

router.use(requireAuth);

router.post('/', saveRecord);
router.get('/', getRecords);
router.get('/:id', getRecordById);
router.put('/:id', updateRecord);
router.delete('/:id', deleteRecord);

module.exports = router;
