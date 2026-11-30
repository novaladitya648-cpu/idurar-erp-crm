const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { paginatedList } = require('@/utils/listHelper');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');

const methods = createCRUDController('AuditLog');

const blocked = handle(async () => {
  throw new HttpError(405, 'Jejak audit tidak dapat dibuat/diubah/dihapus melalui API.');
});
methods.create = blocked;
methods.update = blocked;
methods.delete = blocked;

methods.list = handle((req, res) =>
  paginatedList(mongoose.model('AuditLog'), req, res, { filterable: ['action', 'entity', 'role'] })
);

module.exports = methods;
