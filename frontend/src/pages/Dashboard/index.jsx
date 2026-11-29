import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Collapse, Progress, Row, Statistic, Table, Tag, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { errMsg, get } from '@/services/api';

const STATUS_COLOR = {
  CONFIRMED: 'blue',
  BACKORDER: 'orange',
  PARTIALLY_DELIVERED: 'gold',
  DELIVERED: 'green',
  CANCELLED: 'default',
};

export default function Dashboard() {
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await get('dashboard/summary');
      setD(r.result);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <PageShell
      title="Dashboard Manajemen"
      subtitle={d ? `Diperbarui ${new Date(d.generatedAt).toLocaleString('id-ID')}` : 'Memuat KPI...'}
      extra={[
        <Button key="r" icon={<ReloadOutlined />} loading={loading} onClick={load}>
          Muat Ulang
        </Button>,
      ]}
      maxWidth={1300}
    >
      {!d ? (
        <Alert type="info" message={loading ? 'Memuat data...' : 'Belum ada data.'} />
      ) : (
        <>
          {d.quotes.pendingApprovals > 0 && (
            <Alert
              style={{ marginBottom: 16 }}
              type="warning"
              showIcon
              message={`${d.quotes.pendingApprovals} Quote menunggu persetujuan diskon (Manager/Owner).`}
            />
          )}

          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} lg={6}>
              <Card size="small">
                <Statistic title="Penjualan Bersih" value={money(d.sales.net)} />
                <small>Bulan ini: {money(d.sales.thisMonth)}</small>
              </Card>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Card size="small">
                <Statistic title="Piutang Belum Dilunasi" value={money(d.receivables.outstanding)} valueStyle={{ color: '#cf1322' }} />
                <small>
                  Jatuh tempo: {money(d.receivables.overdue)} ({d.receivables.overdueInvoices} invoice)
                </small>
              </Card>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Card size="small">
                <Statistic title="Stok Tersedia (unit)" value={d.stock.available} />
                <small>
                  Fisik {d.stock.physical} | Reservasi {d.stock.reserved}
                </small>
              </Card>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Card size="small">
                <Statistic title="Margin Kotor" value={money(d.margin.grossMargin)} suffix={`(${d.margin.percent}%)`} />
                <small>Dari item ber-HPP pada invoice</small>
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={12}>
              <Card size="small" title="Pemenuhan Pesanan">
                <Progress percent={d.orders.fulfillmentPercent} />
                <small>
                  Terkirim {d.orders.delivered} dari {d.orders.ordered} unit dipesan
                </small>
                <div style={{ marginTop: 10 }}>
                  {d.orders.byStatus.map((s) => (
                    <Tag key={s._id} color={STATUS_COLOR[s._id]}>
                      {s._id}: {s.count}
                    </Tag>
                  ))}
                  {d.orders.byStatus.length === 0 && <small>Belum ada Sales Order.</small>}
                </div>
                <div style={{ marginTop: 10 }}>
                  <small>
                    Konversi Quote: {d.quotes.converted}/{d.quotes.total} ({d.quotes.conversionPercent}%)
                  </small>
                </div>
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card size="small" title="Kinerja Gudang (unit terkirim)">
                <Table
                  size="small"
                  pagination={false}
                  rowKey={(r) => r.code}
                  dataSource={d.orders.warehousePerformance}
                  locale={{ emptyText: 'Belum ada pengiriman' }}
                  columns={[
                    { title: 'Gudang', render: (_, r) => `${r.code} (${r.city})` },
                    { title: 'Qty Terkirim', dataIndex: 'deliveredQty' },
                    { title: 'Jumlah DO', dataIndex: 'deliveries' },
                  ]}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={14}>
              <Card size="small" title="Stok per Gudang">
                <Table
                  size="small"
                  pagination={false}
                  rowKey={(r) => r.code}
                  dataSource={d.stock.perWarehouse}
                  columns={[
                    { title: 'Gudang', render: (_, r) => `${r.code} - ${r.name}` },
                    { title: 'Fisik', dataIndex: 'physical' },
                    { title: 'Reservasi', dataIndex: 'reserved' },
                    { title: 'Tersedia', dataIndex: 'available' },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} lg={10}>
              <Card size="small" title="Stok Menipis">
                <Table
                  size="small"
                  pagination={false}
                  rowKey={(r) => r.sku}
                  dataSource={d.stock.lowStock}
                  locale={{ emptyText: 'Tidak ada produk di bawah stok minimum' }}
                  columns={[
                    { title: 'SKU', dataIndex: 'sku' },
                    { title: 'Tersedia', dataIndex: 'available' },
                    { title: 'Min', dataIndex: 'minStock' },
                  ]}
                />
              </Card>
            </Col>
          </Row>

          <Collapse
            style={{ marginTop: 16 }}
            items={[
              {
                key: 'def',
                label: 'Definisi, rumus, dan sumber data KPI',
                children: (
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="kpi"
                    dataSource={d.definitions}
                    columns={[
                      { title: 'KPI', dataIndex: 'kpi' },
                      { title: 'Rumus', dataIndex: 'formula' },
                      { title: 'Sumber Data', dataIndex: 'source' },
                    ]}
                  />
                ),
              },
            ]}
          />
        </>
      )}
    </PageShell>
  );
}
