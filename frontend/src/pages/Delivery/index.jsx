import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Popconfirm, Table, Tag, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { errMsg, get, post } from '@/services/api';

export default function Delivery() {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('delivery/list', { page, items: 10, sortBy: 'created', sortValue: -1 });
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

  const makeInvoice = async (d) => {
    try {
      const r = await post(`delivery/invoice/${d._id}`, { termDays: 30 });
      message.success(r.message);
      load();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  return (
    <PageShell
      title="Pengiriman (Delivery)"
      subtitle="Setiap pengiriman mengurangi stok dan menjadi dasar penerbitan invoice."
      extra={[
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
        <Button key="s" onClick={() => navigate('/salesorder')}>
          Ke Sales Order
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
                { title: 'SKU', dataIndex: 'sku' },
                { title: 'Item', dataIndex: 'itemName' },
                { title: 'Gudang', render: (_, it) => (it.warehouse && it.warehouse.code) || '-' },
                { title: 'Qty Terkirim', dataIndex: 'quantity' },
              ]}
            />
          ),
        }}
        columns={[
          { title: 'No. DO', dataIndex: 'code' },
          { title: 'Sales Order', dataIndex: 'salesOrderCode' },
          { title: 'Pelanggan', render: (_, r) => (r.client && r.client.name) || '-' },
          { title: 'Tanggal', dataIndex: 'date', render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm') },
          { title: 'Total Qty', render: (_, r) => r.items.reduce((a, i) => a + i.quantity, 0) },
          {
            title: 'Invoice',
            render: (_, r) =>
              r.invoice ? (
                <Button size="small" type="link" onClick={() => navigate(`/invoice/read/${r.invoice._id}`)}>
                  <Tag color="green">Invoice #{r.invoice.number}</Tag>
                </Button>
              ) : (
                <Tag color="orange">Belum ditagih</Tag>
              ),
          },
          {
            title: 'Aksi',
            render: (_, r) =>
              !r.invoice && (
                <Popconfirm title="Buat invoice dari pengiriman ini?" okText="Buat" cancelText="Batal" onConfirm={() => makeInvoice(r)}>
                  <Button size="small" type="primary">
                    Buat Invoice
                  </Button>
                </Popconfirm>
              ),
          },
        ]}
      />
    </PageShell>
  );
}
