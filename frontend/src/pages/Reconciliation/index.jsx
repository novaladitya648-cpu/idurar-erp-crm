import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Space, Table, Tag, Typography, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import PageShell from '@/components/PageShell';
import { errMsg, get } from '@/services/api';

const { Text } = Typography;

export default function Reconciliation() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('dashboard/reconciliation');
      setData(r.result);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    run();
  }, [run]);

  return (
    <PageShell
      title="Rekonsiliasi Transaksi"
      subtitle="Memeriksa bahwa saldo stok, pengiriman, faktur, pembayaran, dan retur konsisten dengan transaksi sumbernya."
      extra={[
        <Button key="r" type="primary" icon={<ReloadOutlined />} loading={loading} onClick={run}>
          Jalankan Ulang
        </Button>,
      ]}
    >
      {data && (
        <Alert
          style={{ marginBottom: 16 }}
          type={data.ok ? 'success' : 'error'}
          showIcon
          message={data.ok ? 'Semua pemeriksaan LOLOS: tidak ada selisih.' : 'Ditemukan selisih pada satu atau lebih pemeriksaan.'}
        />
      )}
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        {(data ? data.checks : []).map((c) => (
          <Card
            key={c.name}
            size="small"
            title={
              <Space>
                <Tag color={c.ok ? 'green' : 'red'}>{c.ok ? 'OK' : `${c.mismatches.length} selisih`}</Tag>
                {c.name}
              </Space>
            }
            extra={<Text type="secondary">{c.checked} data diperiksa</Text>}
          >
            <div style={{ marginBottom: 6 }}>
              <Text type="secondary">Aturan: {c.description}</Text>
              <br />
              <Text type="secondary">Sumber data: {c.source}</Text>
            </div>
            {!c.ok && (
              <Table
                size="small"
                rowKey={(r, i) => `${r.ref}-${i}`}
                pagination={{ pageSize: 5 }}
                dataSource={c.mismatches}
                columns={[
                  { title: 'Referensi', dataIndex: 'ref' },
                  { title: 'Detail selisih', render: (_, r) => <code style={{ fontSize: 11 }}>{JSON.stringify({ ...r, ref: undefined })}</code> },
                ]}
              />
            )}
          </Card>
        ))}
      </Space>
    </PageShell>
  );
}
