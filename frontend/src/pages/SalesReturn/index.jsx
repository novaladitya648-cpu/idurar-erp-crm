import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Input, InputNumber, Modal, Radio, Select, Table, Tag, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { errMsg, get, listAll, post } from '@/services/api';

export default function SalesReturn() {
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [open, setOpen] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [invoice, setInvoice] = useState(null);
  const [lines, setLines] = useState({});
  const [settlement, setSettlement] = useState('credit');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('salesreturn/list', { page, items: 10, sortBy: 'created', sortValue: -1 });
      setRows(Array.isArray(r.result) ? r.result : []);
      setTotal((r.pagination && r.pagination.count) || 0);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = async () => {
    setInvoice(null);
    setLines({});
    setSettlement('credit');
    setNotes('');
    setOpen(true);
    try {
      setInvoices(await listAll('invoice'));
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const pickInvoice = (id) => {
    const inv = invoices.find((x) => x._id === id);
    setInvoice(inv || null);
    setLines({});
  };

  const setLine = (itemId, patchObj) => setLines((p) => ({ ...p, [itemId]: { condition: 'good', ...(p[itemId] || {}), ...patchObj } }));

  const submit = async () => {
    const items = Object.entries(lines)
      .filter(([, l]) => Number(l.quantity) > 0)
      .map(([itemId, l]) => ({ itemId, quantity: Number(l.quantity), condition: l.condition || 'good', reason: l.reason }));
    if (!invoice || !items.length) {
      message.warning('Pilih invoice dan isi qty retur minimal satu item.');
      return;
    }
    setSaving(true);
    try {
      const r = await post('salesreturn/create', { invoice: invoice._id, items, settlement, notes });
      message.success(r.message, 8);
      setOpen(false);
      load();
    } catch (e) {
      message.error(errMsg(e), 8);
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell
      title="Retur Penjualan"
      subtitle="Barang kondisi baik masuk kembali ke stok; nilai retur mengurangi piutang atau menjadi kredit/refund pelanggan."
      extra={[
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
        <Button key="n" type="primary" icon={<PlusOutlined />} onClick={openModal}>
          Retur Baru
        </Button>,
      ]}
    >
      <Table
        rowKey="_id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, pageSize: 10, total, showSizeChanger: false, onChange: setPage }}
        expandable={{
          expandedRowRender: (r) => (
            <Table
              size="small"
              rowKey="_id"
              pagination={false}
              dataSource={r.items}
              columns={[
                { title: 'Item', dataIndex: 'itemName' },
                { title: 'Qty', dataIndex: 'quantity' },
                { title: 'Kondisi', dataIndex: 'condition', render: (v) => <Tag color={v === 'good' ? 'green' : 'red'}>{v}</Tag> },
                { title: 'Masuk stok', dataIndex: 'restocked', render: (v) => (v ? 'Ya' : 'Tidak') },
                { title: 'Nilai', dataIndex: 'value', render: money },
                { title: 'Alasan', dataIndex: 'reason' },
              ]}
            />
          ),
        }}
        columns={[
          { title: 'No. Retur', dataIndex: 'code' },
          { title: 'Invoice', render: (_, r) => (r.invoice ? `#${r.invoice.number}` : '-') },
          { title: 'Pelanggan', render: (_, r) => (r.client && r.client.name) || '-' },
          { title: 'Tanggal', dataIndex: 'date', render: (v) => dayjs(v).format('DD/MM/YYYY') },
          { title: 'Nilai Retur', dataIndex: 'totalValue', render: money },
          { title: 'Mengurangi Piutang', dataIndex: 'appliedToInvoice', render: money },
          { title: 'Kredit/Refund', dataIndex: 'excessValue', render: money },
          { title: 'Penyelesaian', dataIndex: 'settlement', render: (v) => <Tag>{v === 'credit' ? 'Kredit pelanggan' : 'Refund'}</Tag> },
        ]}
      />

      <Modal
        open={open}
        title="Retur Penjualan Baru"
        onCancel={() => setOpen(false)}
        onOk={submit}
        confirmLoading={saving}
        okText="Catat Retur"
        cancelText="Batal"
        width={820}
      >
        <Select
          showSearch
          style={{ width: '100%', marginBottom: 12 }}
          placeholder="Pilih invoice"
          optionFilterProp="label"
          onChange={pickInvoice}
          options={invoices.map((i) => ({
            value: i._id,
            label: `#${i.number} - ${(i.client && i.client.name) || ''} - ${money(i.total)}`,
          }))}
        />
        {invoice && (
          <>
            <Table
              size="small"
              rowKey="_id"
              pagination={false}
              dataSource={invoice.items}
              columns={[
                { title: 'Item', dataIndex: 'itemName' },
                { title: 'Qty Tagihan', dataIndex: 'quantity' },
                { title: 'Sudah Diretur', render: (_, it) => it.returnedQty || 0 },
                {
                  title: 'Qty Retur',
                  render: (_, it) => (
                    <InputNumber
                      min={0}
                      max={it.quantity - (it.returnedQty || 0)}
                      precision={0}
                      value={lines[it._id] && lines[it._id].quantity}
                      onChange={(v) => setLine(it._id, { quantity: v })}
                    />
                  ),
                },
                {
                  title: 'Kondisi',
                  render: (_, it) => (
                    <Select
                      style={{ width: 120 }}
                      value={(lines[it._id] && lines[it._id].condition) || 'good'}
                      onChange={(v) => setLine(it._id, { condition: v })}
                      options={[
                        { value: 'good', label: 'Baik (restock)' },
                        { value: 'damaged', label: 'Rusak' },
                      ]}
                    />
                  ),
                },
                {
                  title: 'Alasan',
                  render: (_, it) => (
                    <Input
                      placeholder="Alasan"
                      value={lines[it._id] && lines[it._id].reason}
                      onChange={(e) => setLine(it._id, { reason: e.target.value })}
                    />
                  ),
                },
              ]}
            />
            <Alert
              style={{ margin: '12px 0' }}
              type="info"
              showIcon
              message="Nilai retur dihitung dari harga setelah diskon dan pajak. Jika invoice sudah lunas, selisihnya menjadi kredit pelanggan atau refund (tidak digandakan)."
            />
            <Radio.Group value={settlement} onChange={(e) => setSettlement(e.target.value)}>
              <Radio value="credit">Kredit pelanggan</Radio>
              <Radio value="refund">Refund uang</Radio>
            </Radio.Group>
            <Input.TextArea rows={2} style={{ marginTop: 12 }} placeholder="Catatan" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </>
        )}
      </Modal>
    </PageShell>
  );
}
