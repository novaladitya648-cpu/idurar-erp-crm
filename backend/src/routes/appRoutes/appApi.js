const express = require('express');
const { catchErrors } = require('@/handlers/errorHandlers');
const router = express.Router();

const appControllers = require('@/controllers/appControllers');
const { routesList } = require('@/models/utils');
const guard = require('@/middlewares/permission');

// CRUD generik untuk semua model + guard hak akses (config/permissions.js)
const routerApp = (entity, controller) => {
  router.route(`/${entity}/create`).post(guard(`${entity}:create`), catchErrors(controller['create']));
  router.route(`/${entity}/read/:id`).get(guard(`${entity}:read`), catchErrors(controller['read']));
  router.route(`/${entity}/update/:id`).patch(guard(`${entity}:update`), catchErrors(controller['update']));
  router.route(`/${entity}/delete/:id`).delete(guard(`${entity}:delete`), catchErrors(controller['delete']));
  router.route(`/${entity}/search`).get(guard(`${entity}:search`), catchErrors(controller['search']));
  router.route(`/${entity}/list`).get(guard(`${entity}:list`), catchErrors(controller['list']));
  router.route(`/${entity}/listAll`).get(guard(`${entity}:listAll`), catchErrors(controller['listAll']));
  router.route(`/${entity}/filter`).get(guard(`${entity}:filter`), catchErrors(controller['filter']));
  router.route(`/${entity}/summary`).get(guard(`${entity}:summary`), catchErrors(controller['summary']));

  if (entity === 'invoice' || entity === 'quote' || entity === 'payment') {
    router.route(`/${entity}/mail`).post(catchErrors(controller['mail']));
  }
};

routesList.forEach(({ entity, controllerName }) => {
  const controller = appControllers[controllerName];
  routerApp(entity, controller);
});

// ---------- Quote ----------
const quote = appControllers['quoteController'];
router.route('/quote/convert/:id').get(guard('quote:convert'), catchErrors(quote.convert));
router.route('/quote/status/:id').post(guard('quote:status'), catchErrors(quote.status));
router.route('/quote/approve/:id').post(guard('quote:approve'), catchErrors(quote.approve));
router.route('/quote/reject/:id').post(guard('quote:reject'), catchErrors(quote.reject));
router.route('/quote/availability/:id').get(catchErrors(quote.availability));

// ---------- Sales Order ----------
const so = appControllers['salesOrderController'];
router.route('/salesorder/reserve/:id').post(guard('salesorder:reserve'), catchErrors(so.reserve));
router.route('/salesorder/deliver/:id').post(guard('salesorder:deliver'), catchErrors(so.deliver));
router.route('/salesorder/cancel/:id').post(guard('salesorder:cancel'), catchErrors(so.cancel));

// ---------- Delivery -> Invoice ----------
const delivery = appControllers['deliveryController'];
router.route('/delivery/invoice/:id').post(guard('delivery:invoice'), catchErrors(delivery.invoice));

// ---------- Stok ----------
const stockController = appControllers['stockController'];
router.route('/stock/movement').post(guard('stock:movement'), catchErrors(stockController.recordMovement));
router.route('/stock/ledger').get(catchErrors(stockController.listLedger));
router.route('/stock/summary').get(catchErrors(stockController.summary));
router.route('/stock/check').post(catchErrors(stockController.check));

// ---------- Dashboard & rekonsiliasi ----------
const dashboard = appControllers['dashboardController'];
router.route('/dashboard/summary').get(catchErrors(dashboard.summary));
router
  .route('/dashboard/reconciliation')
  .get(guard('dashboard:reconciliation'), catchErrors(dashboard.reconciliation));

module.exports = router;
