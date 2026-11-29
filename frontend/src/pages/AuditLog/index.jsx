import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Space, Table, Tag, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { errMsg, get } from '@/services/api';

const colorOf = (a = '') => {
  if (a.includes('DENIED') || a.includes('REJECT') || a.includes('DELETED')) return 'red';
  if (a.includes('APPROVED') || a.includes('CREATED') || a.includes('RECORDED')) return 'green';
  return 'blue';
};

export default function AuditLog() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, items: 15, sortBy: 'created', sortValue: -1 };
      if (action) {
        params.filter = 'action';
        params.equal = action.toUpperCase();
      }
      const r = await get('auditlog/list', params);
      setRows(Array.isArray(r.result) ? r.result : []);
      setTotal((r.pagination && r.pagination.count) || 0);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [page, action]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <PageShell
      title="Audit Trail"
      subtitle="Jejak siapa melakukan apa dan kapan. Data ini tidak dapat diubah atau dihapus lewat API (hanya Owner/Manager)."
      extra={[
        <Input.Search
          key="s"
          placeholder="Filter aksi, mis. QUOTE_APPROVED"
          allowClear
          onSearch={(v) => {
            setPage(1);
            setAction(v.trim());
          }}
          style={{ width: 280 }}
        />,
        <Button key="r" icon={<ReloadOutlined />} onClick={load}>
          Muat Ulang
        </Button>,
      ]}
    >
      <Table
        rowKey="_id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, pageSize: 15, total, showSizeChanger: false, onChange: setPage }}
        columns={[
          { title: 'Waktu', dataIndex: 'created', render: (v) => dayjs(v).format('DD/MM/YYYY HH:mm:ss') },
          { title: 'Pengguna', dataIndex: 'userName' },
          { title: 'Role', dataIndex: 'role', render: (v) => <Tag>{v}</Tag> },
          { title: 'Aksi', dataIndex: 'action', render: (v) => <Tag color={colorOf(v)}>{v}</Tag> },
          { title: 'Dokumen', dataIndex: 'reference' },
          {
            title: 'Detail',
            dataIndex: 'details',
            render: (d) => (d ? <code style={{ fontSize: 11 }}>{JSON.stringify(d)}</code> : '-'),
          },
        ]}
      />
    </PageShell>
  );
}
