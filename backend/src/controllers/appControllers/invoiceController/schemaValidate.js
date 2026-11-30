const Joi = require('joi');
const objectid = Joi.string().length(24).hex();

// Skema longgar untuk field tambahan (diskon, produk, dll), tetapi hanya field yang
// di-whitelist di controller yang benar-benar disimpan.
const schema = Joi.object({
  client: Joi.alternatives().try(Joi.string(), Joi.object()).required(),
  number: Joi.number().required(),
  year: Joi.number().required(),
  status: Joi.string().required(),
  notes: Joi.string().allow(''),
  expiredDate: Joi.date().required(),
  date: Joi.date().required(),
  taxRate: Joi.number().min(0).max(100).required(),
  discountPercent: Joi.number().min(0).max(100).default(0),
  items: Joi.array()
    .items(
      Joi.object({
        _id: Joi.string().allow('').optional(),
        product: objectid.allow(null, '').optional(),
        warehouse: objectid.allow(null, '').optional(),
        itemName: Joi.string().required(),
        description: Joi.string().allow(''),
        quantity: Joi.number().min(0.0001).required(),
        price: Joi.number().min(0).required(),
        total: Joi.number().optional(),
      }).unknown(true)
    )
    .required(),
}).unknown(true);

module.exports = schema;
