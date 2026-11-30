// Daftar berhalaman generik dengan populate manual & filter aman.
async function paginatedList(Model, req, res, { populate = [], filterable = [] } = {}) {
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.items) || 10, 500);
  const skip = page * limit - limit;
  const { sortBy = 'created', sortValue = -1, filter, equal, q } = req.query;

  const where = { removed: false };
  if (filter && equal !== undefined && typeof equal !== 'object') {
    where[String(filter)] = equal;
  }
  for (const key of filterable) {
    const v = req.query[key];
    if (v !== undefined && v !== '' && typeof v !== 'object') where[key] = v;
  }
  const fieldsArray = req.query.fields ? String(req.query.fields).split(',') : [];
  if (fieldsArray.length && q) {
    const esc = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    where.$or = fieldsArray.map((f) => ({ [f]: { $regex: new RegExp(esc, 'i') } }));
  }

  let query = Model.find(where)
    .skip(skip)
    .limit(limit)
    .sort({ [sortBy]: Number(sortValue) || -1 });
  for (const p of populate) query = query.populate(p);

  const [result, count] = await Promise.all([query.exec(), Model.countDocuments(where)]);
  const pagination = { page, pages: Math.ceil(count / limit), count };
  return res.status(count > 0 ? 200 : 203).json({
    success: true,
    result,
    pagination,
    message: count > 0 ? 'Successfully found all documents' : 'Collection is Empty',
  });
}

async function readOne(Model, req, res, { populate = [] } = {}) {
  let query = Model.findOne({ _id: req.params.id, removed: false });
  for (const p of populate) query = query.populate(p);
  const result = await query.exec();
  if (!result) {
    return res.status(404).json({ success: false, result: null, message: 'No document found ' });
  }
  return res.status(200).json({ success: true, result, message: 'we found this document ' });
}

module.exports = { paginatedList, readOne };
