const express = require('express');
const { requireAuth } = require('../middleware/auth');
const handlers = require('../controllers/financeModulesController');

function buildModuleRouter(moduleHandlers) {
  const router = express.Router();
  router.use(requireAuth);
  router.get('/', moduleHandlers.list);
  router.post('/', moduleHandlers.create);
  router.put('/:id', moduleHandlers.update);
  router.delete('/:id', moduleHandlers.remove);
  return router;
}

module.exports = {
  incomeRouter: buildModuleRouter(handlers.income),
  expensesRouter: buildModuleRouter(handlers.expenses),
  savingsRouter: buildModuleRouter(handlers.savings),
  assetsRouter: buildModuleRouter(handlers.assets),
  insuranceRouter: buildModuleRouter(handlers.insurance),
  loansRouter: buildModuleRouter(handlers.loans),
};
