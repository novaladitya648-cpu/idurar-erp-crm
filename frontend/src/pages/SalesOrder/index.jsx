import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, InputNumber, Modal, Popconfirm, Space, Table, Tag, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { errData, errMsg, get, post } from '@/services/api';

export const SO_COLOR = {
  CONFIRMED: 'blue',
  BACKORDER: 'orange',
  PARTIALLY_DELIVERED: 'gold',
  DELIVERED: 'green',
  CANCELLED: 'default',
};

export default function SalesOrder() {
  const navigate = useNavigate();
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [expanded, setExpanded] = useState({});

  const [deliverFor, setDeliverFor] = useState(null);
  const [qtys, setQtys] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('salesorder/list', { page, items: 10, sortBy: 'created', sortValue: -1 });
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

  const loadDetail = async (id) => {
    try {
      const r = await get(`salesorder/read/${id}`);
      setExpanded((p) => ({ ...p, [id]: r.result }));
      return r.result;
    } catch (e) {
      message.error(errMsg(e));
      return null;
    }
  };

  const reserve = async (so, mode) => {
    setBusy(true);
    try {
      const r = await post(`salesorder/reserve/${so._id}`, { mode });
      message.success(r.message);
      await Promise.all([load(), loadDetail(so._id)]);
    } catch (e) {
      const d = errData(e);
      message.error(errMsg(e));
      if (d.shortages) {
        Modal.warning({
          title: 'Stok masih kurang',
          content: d.shortages.map((s) => `${s.sku}: kurang ${s.short}`).join(', '),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const openDeliver = async (so) => {
    const full = expanded[so._id] || (await loadDetail(so._id));
    if (!full) return;
    const init = {};
    full.items.forEach((it) => {
      init[it._id] = it.reservedQty;
    });
    setQtys(init);
    setDeliverFor(full);
  };

  const doDeliver = async () => {
    const items = Object.entries(qtys)
      .filter(([, q]) => Number(q) > 0)
      .map(([itemId, quantity]) => ({ itemId, quantity: Number(quantity) }));
    setBusy(true);
    try {
      const r = await post(`salesorder/deliver/${deliverFor._id}`, { items });
      message.success(r.message);
      setDeliverFor(null);
      await load();
      setExpanded({});
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (so) => {
    try {
      const r = await post(`salesorder/cancel/${so._id}`);
      message.success(r.message);
      setExpanded({});
      load();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  return (
    <PageShell
      title="Sales Order"
      subtitle="Pesanan hasil konversi Quote. Stok direservasi saat order dibuat dan berkurang saat barang dikirim."
      extra={[
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
        <Button key="d" onClick={() => navigate('/delivery')}>
          Pengiriman
        </Button>,
        <Button key="q" type="primary" onClick={() => navigate('/quote')}>
          Ke Quotation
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
          onExpand: (open, r) => {
            if (open && !expanded[r._id]) loadDetail(r._id);
          },
          expandedRowRender: (r) => {
            const d = expanded[r._id];
            if (!d) return 'Memuat detail...';
            return (
              <Table
                size="small"
                rowKey="_id"
                pagination={false}
                dataSource={d.items}
                columns={[
                  { title: 'SKU', dataIndex: 'sku' },
                  { title: 'Gudang', render: (_, it) => (it.warehouse && it.warehouse.code) || '-' },
                  { title: 'Dipesan', dataIndex: 'quantity' },
                  { title: 'Direservasi', dataIndex: 'reservedQty' },
                  { title: 'Terkirim', dataIndex: 'deliveredQty' },
                  { title: 'Diretur', dataIndex: 'returnedQty' },
                  {
                    title: 'Backorder',
                    render: (_, it) => {
                      const b = Math.max(0, it.quantity - it.deliveredQty - it.reservedQty);
                      return b > 0 ? <Tag color="orange">{b}</Tag> : 0;
                    },
                  },
                  { title: 'Harga', dataIndex: 'price', render: money },
                ]}
              />
            );
          },
        }}
        columns={[
          { title: 'No. SO', dataIndex: 'code' },
          { title: 'Dari Quote', dataIndex: 'quoteCode' },
          { title: 'Pelanggan', render: (_, r) => (r.client && r.client.name) || '-' },
          { title: 'Tanggal', dataIndex: 'date', render: (v) => dayjs(v).format('DD/MM/YYYY') },
          { title: 'Total', dataIndex: 'total', render: money },
          { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={SO_COLOR[v]}>{v}</Tag> },
          {
            title: 'Aksi',
            render: (_, r) => {
              const open = !['DELIVERED', 'CANCELLED'].includes(r.status);
              return (
                <Space wrap>
                  {open && (
                    <Button size="small" type="primary" disabled={busy} onClick={() => openDeliver(r)}>
                      Kirim Barang
                    </Button>
                  )}
                  {open && (
                    <Button size="small" disabled={busy} onClick={() => reserve(r, 'partial')}>
                      Reservasi Ulang
                    </Button>
                  )}
                  {open && (
                    <Button size="small" disabled={busy} onClick={() => reserve(r, 'transfer')}>
                      Reservasi + Transfer
                    </Button>
                  )}
                  {['DELIVERED', 'PARTIALLY_DELIVERED'].includes(r.status) && (
                    <Button size="small" onClick={() => navigate('/delivery')}>
                      Buat Invoice
                    </Button>
                  )}
                  {open && r.status !== 'PARTIALLY_DELIVERED' && (
                    <Popconfirm title="Batalkan Sales Order dan lepas reservasi?" okText="Batalkan" cancelText="Tidak" onConfirm={() => cancel(r)}>
                      <Button size="small" danger>
                        Batalkan
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
              );
            },
          },
        ]}
      />

      <Modal
        open={!!deliverFor}
        title={deliverFor ? `Kirim Barang - ${deliverFor.code}` : ''}
        onCancel={() => setDeliverFor(null)}
        onOk={doDeliver}
        confirmLoading={busy}
        okText="Catat Pengiriman"
        cancelText="Batal"
        width={680}
      >
        {deliverFor && (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="Qty kirim tidak boleh melebihi stok yang sudah direservasi. Item backorder perlu reservasi ulang setelah stok masuk."
            />
            <Table
              size="small"
              rowKey="_id"
              pagination={false}
              dataSource={deliverFor.items}
              columns={[
                { title: 'SKU', dataIndex: 'sku' },
                { title: 'Gudang', render: (_, it) => (it.warehouse && it.warehouse.code) || '-' },
                { title: 'Sisa Pesanan', render: (_, it) => it.quantity - it.deliveredQty },
                { title: 'Direservasi', dataIndex: 'reservedQty' },
                {
                  title: 'Qty Kirim',
                  render: (_, it) => (
                    <InputNumber
                      min={0}
                      max={it.reservedQty}
                      precision={0}
                      value={qtys[it._id]}
                      onChange={(v) => setQtys((p) => ({ ...p, [it._id]: v }))}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </Modal>
    </PageShell>
  );
}
