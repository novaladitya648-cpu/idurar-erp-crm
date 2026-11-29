import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Col, DatePicker, Divider, Form, Input, InputNumber, Row, Select, Space, Typography, message } from 'antd';
import { MinusCircleOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { currentRole, errMsg, get, listAll, patch, post } from '@/services/api';

const { Text } = Typography;
const LIMITS = { owner: 30, manager: 15, sales: 5, warehouse: 0, finance: 0 };

export default function QuoteEditor({ id }) {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });

  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [stockRows, setStockRows] = useState(null);
  const [loaded, setLoaded] = useState(!id);

  const role = currentRole();
  const limit = LIMITS[role] ?? 0;

  useEffect(() => {
    (async () => {
      try {
        const [c, p, w, t] = await Promise.all([
          listAll('client'),
          listAll('product'),
          listAll('warehouse'),
          listAll('taxes'),
        ]);
        setClients(c);
        setProducts(p);
        setWarehouses(w);
        setTaxes(t);
        if (!id) {
          const def = t.find((x) => x.isDefault) || t[0];
          form.setFieldsValue({
            date: dayjs(),
            expiredDate: dayjs().add(14, 'day'),
            taxRate: def ? def.taxValue : 0,
            discountPercent: 0,
            items: [{ quantity: 1 }],
          });
        }
      } catch (e) {
        message.error(errMsg(e));
      }
    })();
  }, [id, form]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const r = await get(`quote/read/${id}`);
        const q = r.result;
        form.setFieldsValue({
          client: q.client && q.client._id,
          date: dayjs(q.date),
          expiredDate: dayjs(q.expiredDate),
          taxRate: q.taxRate,
          discountPercent: q.discountPercent,
          notes: q.notes,
          items: q.items.map((it) => ({
            product: it.product && (it.product._id || it.product),
            warehouse: it.warehouse && (it.warehouse._id || it.warehouse),
            itemName: it.itemName,
            quantity: it.quantity,
            price: it.price,
          })),
        });
        setLoaded(true);
      } catch (e) {
        message.error(errMsg(e));
      }
    })();
  }, [id, form]);

  const items = Form.useWatch('items', form) || [];
  const discountPercent = Form.useWatch('discountPercent', form) || 0;
  const taxRate = Form.useWatch('taxRate', form) || 0;

  const totals = useMemo(() => {
    const sub = items.reduce((a, it) => a + (Number(it && it.quantity) || 0) * (Number(it && it.price) || 0), 0);
    const disc = (sub * Number(discountPercent || 0)) / 100;
    const taxable = sub - disc;
    const tax = (taxable * Number(taxRate || 0)) / 100;
    return { sub, disc, tax, total: taxable + tax };
  }, [items, discountPercent, taxRate]);

  const onProductChange = (index, productId) => {
    const p = products.find((x) => x._id === productId);
    if (!p) return;
    const list = form.getFieldValue('items') || [];
    list[index] = { ...list[index], product: productId, price: p.sellingPrice, itemName: p.name };
    form.setFieldsValue({ items: [...list] });
  };

  const payloadFrom = (v) => ({
    client: v.client,
    date: v.date.toISOString(),
    expiredDate: v.expiredDate.toISOString(),
    taxRate: Number(v.taxRate || 0),
    discountPercent: Number(v.discountPercent || 0),
    notes: v.notes || '',
    items: (v.items || []).map((it) => ({
      product: it.product,
      warehouse: it.warehouse || undefined,
      itemName: it.itemName,
      quantity: Number(it.quantity),
      price: Number(it.price),
    })),
  });

  const checkStock = async () => {
    try {
      const v = await form.validateFields(['items']);
      setChecking(true);
      const r = await post('stock/check', {
        items: (v.items || []).map((it) => ({ product: it.product, quantity: it.quantity, warehouse: it.warehouse })),
      });
      setStockRows(r.result);
    } catch (e) {
      if (!(e && e.errorFields)) message.error(errMsg(e));
    } finally {
      setChecking(false);
    }
  };

  const submit = async () => {
    try {
      const v = await form.validateFields();
      setSaving(true);
      const body = payloadFrom(v);
      const r = id ? await patch(`quote/update/${id}`, body) : await post('quote/create', body);
      if (r.success === false) throw new Error(r.message);
      message.success(r.message);
      navigate(`/quote/read/${r.result._id}`);
    } catch (e) {
      if (!(e && e.errorFields)) message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell
      title={id ? 'Ubah Quotation' : 'Quotation Baru'}
      subtitle="Periksa pelanggan, harga, diskon, dan ketersediaan stok sebelum menerbitkan penawaran."
      extra={[
        <Button key="b" onClick={() => navigate('/quote')}>
          Kembali
        </Button>,
      ]}
    >
      <Form form={form} layout="vertical" disabled={!loaded}>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item name="client" label="Pelanggan" rules={[{ required: true, message: 'Pilih pelanggan' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Pilih pelanggan"
                options={clients.map((c) => ({ value: c._id, label: c.name }))}
              />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="date" label="Tanggal" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="expiredDate" label="Berlaku s/d" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="taxRate" label="Pajak" rules={[{ required: true, message: 'Pilih pajak' }]}>
              <Select
                placeholder="Pilih pajak"
                options={taxes.map((t) => ({ value: t.taxValue, label: `${t.taxName} (${t.taxValue}%)` }))}
              />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item
              name="discountPercent"
              label="Diskon (%)"
              extra={`Batas Anda (${role}): ${limit}%`}
              rules={[{ required: true }]}
            >
              <InputNumber min={0} max={30} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>

        {Number(discountPercent) > limit && (
          <Alert
            style={{ marginBottom: 12 }}
            type="warning"
            showIcon
            message={`Diskon ${discountPercent}% melebihi kewenangan Anda (${limit}%). Quote tetap tersimpan, tetapi baru dapat diterima/dikonversi setelah disetujui Manager/Owner.`}
          />
        )}

        <Divider orientation="left">Item</Divider>
        <Form.List name="items">
          {(fields, { add, remove }) => (
            <>
              {fields.map(({ key, name, ...rest }) => (
                <Row gutter={8} key={key} align="top">
                  <Col xs={24} md={8}>
                    <Form.Item {...rest} name={[name, 'product']} rules={[{ required: true, message: 'Pilih produk' }]}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="Produk"
                        onChange={(val) => onProductChange(name, val)}
                        options={products.map((p) => ({ value: p._id, label: `${p.sku} - ${p.name}` }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={5}>
                    <Form.Item {...rest} name={[name, 'warehouse']}>
                      <Select
                        allowClear
                        placeholder="Gudang (otomatis)"
                        options={warehouses.map((w) => ({ value: w._id, label: `${w.code} - ${w.city}` }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={8} md={3}>
                    <Form.Item {...rest} name={[name, 'quantity']} rules={[{ required: true, message: 'Qty' }]}>
                      <InputNumber min={1} precision={0} placeholder="Qty" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={10} md={4}>
                    <Form.Item {...rest} name={[name, 'price']} rules={[{ required: true, message: 'Harga' }]}>
                      <InputNumber min={0} placeholder="Harga" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={6} md={3} style={{ paddingTop: 5 }}>
                    <Text strong>
                      {money((Number(items[name] && items[name].quantity) || 0) * (Number(items[name] && items[name].price) || 0))}
                    </Text>
                  </Col>
                  <Col xs={2} md={1}>
                    <Form.Item {...rest} name={[name, 'itemName']} hidden>
                      <Input />
                    </Form.Item>
                    {fields.length > 1 && <MinusCircleOutlined style={{ marginTop: 9 }} onClick={() => remove(name)} />}
                  </Col>
                </Row>
              ))}
              <Space>
                <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ quantity: 1 })}>
                  Tambah Item
                </Button>
                <Button icon={<SearchOutlined />} loading={checking} onClick={checkStock}>
                  Cek Ketersediaan Stok
                </Button>
              </Space>
            </>
          )}
        </Form.List>

        {stockRows && (
          <Card size="small" style={{ marginTop: 12 }} title="Hasil pengecekan stok">
            {stockRows.map((r) => (
              <Alert
                key={r.sku}
                style={{ marginBottom: 6 }}
                type={r.sufficientAtWarehouse ? 'success' : r.sufficientInNetwork ? 'warning' : 'error'}
                showIcon
                message={`${r.sku}: diminta ${r.requested}, tersedia di ${r.warehouse || '-'}: ${r.availableAtWarehouse}, total semua gudang: ${r.totalAvailable}`}
                description={r.advice}
              />
            ))}
          </Card>
        )}

        <Form.Item name="notes" label="Catatan" style={{ marginTop: 16 }}>
          <Input.TextArea rows={2} />
        </Form.Item>

        <Card size="small" style={{ maxWidth: 380, marginLeft: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Subtotal</span>
            <b>{money(totals.sub)}</b>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Diskon ({discountPercent}%)</span>
            <b>- {money(totals.disc)}</b>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Pajak ({taxRate}%)</span>
            <b>{money(totals.tax)}</b>
          </div>
          <Divider style={{ margin: '8px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16 }}>
            <span>Total</span>
            <b>{money(totals.total)}</b>
          </div>
        </Card>

        <div style={{ textAlign: 'right', marginTop: 20 }}>
          <Button type="primary" size="large" loading={saving} onClick={submit}>
            {id ? 'Simpan Perubahan' : 'Simpan Quotation'}
          </Button>
        </div>
      </Form>
    </PageShell>
  );
}
