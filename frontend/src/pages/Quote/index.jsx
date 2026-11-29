import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Select, Space, Table, Tag, message } from 'antd';
import { EyeOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { errMsg, get } from '@/services/api';
import { APPROVAL_COLOR, APPROVAL_LABEL, QUOTE_STATUS_COLOR } from './constants';

export default function Quote() {
  const navigate = useNavigate();
  const { moneyFormatter } = useMoney();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('quote/list', { page, items: 10, sortBy: 'created', sortValue: -1, status });
      setRows(Array.isArray(r.result) ? r.result : []);
      setTotal((r.pagination && r.pagination.count) || 0);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <PageShell
      title="Quotation"
      subtitle="Penawaran harga. Quote yang diterima pelanggan dikonversi menjadi Sales Order dengan reservasi stok."
      extra={[
        <Select
          key="f"
          allowClear
          placeholder="Filter status"
          style={{ width: 160 }}
          value={status}
          onChange={(v) => {
            setPage(1);
            setStatus(v);
          }}
          options={Object.keys(QUOTE_STATUS_COLOR).map((s) => ({ value: s, label: s }))}
        />,
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
        <Button key="n" type="primary" icon={<PlusOutlined />} onClick={() => navigate('/quote/create')}>
          Quote Baru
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
        columns={[
          { title: 'No.', dataIndex: 'code' },
          { title: 'Pelanggan', render: (_, r) => (r.client && r.client.name) || '-' },
          { title: 'Tanggal', dataIndex: 'date', render: (v) => dayjs(v).format('DD/MM/YYYY') },
          { title: 'Diskon', dataIndex: 'discountPercent', render: (v) => `${v || 0}%` },
          { title: 'Total', dataIndex: 'total', render: (v) => moneyFormatter({ amount: v }) },
          { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={QUOTE_STATUS_COLOR[v]}>{v}</Tag> },
          {
            title: 'Persetujuan Diskon',
            dataIndex: 'approvalStatus',
            render: (v) => <Tag color={APPROVAL_COLOR[v]}>{APPROVAL_LABEL[v] || v}</Tag>,
          },
          {
            title: 'Aksi',
            render: (_, r) => (
              <Space>
                <Button size="small" icon={<EyeOutlined />} onClick={() => navigate(`/quote/read/${r._id}`)}>
                  Buka
                </Button>
              </Space>
            ),
          },
        ]}
      />
    </PageShell>
  );
}
