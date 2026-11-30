import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, InputNumber, Select, Space, Table, Tabs, Tag, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { errMsg, get, listAll, post } from '@/services/api';

const TYPE_COLOR = {
  IN: 'green',
  OUT: 'red',
  RETURN: 'cyan',
  RESERVE: 'orange',
  RELEASE: 'gold',
  ADJUSTMENT: 'purple',
  TRANSFER_IN: 'blue',
  TRANSFER_OUT: 'geekblue',
};

export default function StockMovement() {
  const [form] = Form.useForm();
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [type, setType] = useState('IN');
  const [saving, setSaving] = useState(false);
  const [balances, setBalances] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [b, l] = await Promise.all([get('stock/summary'), get('stock/ledger', { limit: 100 })]);
      setBalances((b.result && b.result.balances) || []);
      setLedger(Array.isArray(l.result) ? l.result : []);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setProducts(await listAll('product'));
        setWarehouses(await listAll('warehouse'));
      } catch (e) {
        message.error(errMsg(e));
      }
    })();
    load();
  }, [load]);

  const submit = async () => {
    try {
      const v = await form.validateFields();
      setSaving(true);
      const r = await post('stock/movement', {
        type: v.type,
        product: v.product,
        warehouse: v.warehouse,
        targetWarehouse: v.targetWarehouse,
        qty: v.qty,
        notes: v.notes,
      });
      message.success(r.message);
      form.resetFields(['qty', 'notes']);
      load();
    } catch (e) {
      if (!(e && e.errorFields)) message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const items = [
    {
      key: 'move',
      label: 'Mutasi Stok',
      children: (
        <Card size="small" style={{ maxWidth: 560 }}>
          <Form form={form} layout="vertical" initialValues={{ type: 'IN' }}>
            <Form.Item name="type" label="Jenis Mutasi" rules={[{ required: true }]}>
              <Select
                onChange={setType}
                options={[
                  { value: 'IN', label: 'Stok Masuk (penerimaan barang)' },
                  { value: 'OUT', label: 'Stok Keluar (non-penjualan)' },
                  { value: 'TRANSFER', label: 'Transfer Antar-Gudang' },
                  { value: 'ADJUSTMENT', label: 'Penyesuaian / Stock Opname (Manager/Owner)' },
                ]}
              />
            </Form.Item>
            <Form.Item name="product" label="Produk" rules={[{ required: true, message: 'Pilih produk' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={products.map((p) => ({ value: p._id, label: `${p.sku} - ${p.name}` }))}
              />
            </Form.Item>
            <Form.Item name="warehouse" label={type === 'TRANSFER' ? 'Gudang Asal' : 'Gudang'} rules={[{ required: true, message: 'Pilih gudang' }]}>
              <Select options={warehouses.map((w) => ({ value: w._id, label: `${w.code} - ${w.city}` }))} />
            </Form.Item>
            {type === 'TRANSFER' && (
              <Form.Item name="targetWarehouse" label="Gudang Tujuan" rules={[{ required: true, message: 'Pilih gudang tujuan' }]}>
                <Select options={warehouses.map((w) => ({ value: w._id, label: `${w.code} - ${w.city}` }))} />
              </Form.Item>
            )}
            <Form.Item
              name="qty"
              label={type === 'ADJUSTMENT' ? 'Saldo Fisik Baru (hasil opname)' : 'Jumlah'}
              rules={[{ required: true, message: 'Isi jumlah' }]}
            >
              <InputNumber min={type === 'ADJUSTMENT' ? 0 : 1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="notes" label="Catatan">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Button type="primary" loading={saving} onClick={submit}>
              Catat Mutasi
            </Button>
          </Form>
        </Card>
      ),
    },
    {
      key: 'balance',
      label: 'Saldo per Gudang',
      children: (
        <Table
          size="small"
          rowKey="_id"
          loading={loading}
          dataSource={balances}
          pagination={{ pageSize: 15 }}
          columns={[
            { title: 'Gudang', render: (_, r) => (r.warehouse && `${r.warehouse.code} - ${r.warehouse.city}`) || '-' },
            { title: 'SKU', render: (_, r) => (r.product && r.product.sku) || '-' },
            { title: 'Produk', render: (_, r) => (r.product && r.product.name) || '-' },
            { title: 'Fisik', dataIndex: 'physicalQty' },
            { title: 'Reservasi', dataIndex: 'reservedQty' },
            {
              title: 'Tersedia',
              dataIndex: 'availableQty',
              render: (v, r) => (r.product && v <= (r.product.minStock || 0) ? <Tag color="red">{v}</Tag> : v),
            },
          ]}
        />
      ),
    },
    {
      key: 'ledger',
      label: 'Riwayat Mutasi (Ledger)',
      children: (
        <Table
          size="small"
          rowKey="_id"
          loading={loading}
          dataSource={ledger}
          pagination={{ pageSize: 15 }}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Waktu', dataIndex: 'created', render: (v) => dayjs(v).format('DD/MM/YY HH:mm') },
            { title: 'Jenis', dataIndex: 'type', render: (v) => <Tag color={TYPE_COLOR[v]}>{v}</Tag> },
            { title: 'Gudang', render: (_, r) => (r.warehouse && r.warehouse.code) || '-' },
            { title: 'SKU', render: (_, r) => (r.product && r.product.sku) || '-' },
            { title: 'Perubahan', dataIndex: 'qtyChange' },
            { title: 'Saldo Fisik', dataIndex: 'balanceAfter' },
            { title: 'Referensi', dataIndex: 'referenceNumber' },
            { title: 'Catatan', dataIndex: 'notes' },
          ]}
        />
      ),
    },
  ];

  return (
    <PageShell
      title="Mutasi & Saldo Stok"
      subtitle="Stok masuk, keluar, transfer antar-gudang, dan opname. Semua perubahan tercatat di ledger."
      extra={[
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
      ]}
    >
      <Alert
        style={{ marginBottom: 12 }}
        type="info"
        showIcon
        message="Reservasi dan pengeluaran stok akibat penjualan dilakukan otomatis lewat Sales Order dan Pengiriman, bukan manual."
      />
      <Tabs items={items} />
    </PageShell>
  );
}
