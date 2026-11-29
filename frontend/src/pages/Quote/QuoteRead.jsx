import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Descriptions, Modal, Popconfirm, Space, Table, Tag, message } from 'antd';
import dayjs from 'dayjs';
import PageShell from '@/components/PageShell';
import { useMoney } from '@/settings';
import { errData, errMsg, get, del, post } from '@/services/api';
import { APPROVAL_COLOR, APPROVAL_LABEL, QUOTE_STATUS_COLOR } from './constants';

export default function QuoteRead() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });

  const [q, setQ] = useState(null);
  const [busy, setBusy] = useState(false);
  const [avail, setAvail] = useState(null);
  const [shortage, setShortage] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await get(`quote/read/${id}`);
      setQ(r.result);
    } catch (e) {
      message.error(errMsg(e));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.success === false) throw new Error(r.message);
      message.success((r && r.message) || okMsg);
      await load();
      return r;
    } catch (e) {
      message.error(errMsg(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status) => run(() => post(`quote/status/${id}`, { status }));
  const approve = () => run(() => post(`quote/approve/${id}`));
  const reject = () => run(() => post(`quote/reject/${id}`, { reason: 'Ditolak oleh approver' }));

  const checkAvailability = async () => {
    try {
      const r = await get(`quote/availability/${id}`);
      setAvail(r.result);
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const convert = async (mode) => {
    setBusy(true);
    try {
      const r = await get(`quote/convert/${id}`, { mode });
      message.success(r.message);
      (r.warnings || []).forEach((w) => message.warning(w, 6));
      setShortage(null);
      navigate('/salesorder');
    } catch (e) {
      const d = errData(e);
      if (e.response && e.response.status === 409 && d.shortages) {
        setShortage({ message: d.message, rows: d.shortages, mode });
      } else {
        message.error(errMsg(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      const r = await del(`quote/delete/${id}`);
      message.success(r.message);
      navigate('/quote');
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  if (!q) return <PageShell title="Quotation">Memuat...</PageShell>;

  const editable = ['draft', 'pending', 'sent'].includes(q.status);

  return (
    <PageShell
      title={`Quotation ${q.code || ''}`}
      subtitle={q.client && q.client.name}
      extra={[
        <Button key="b" onClick={() => navigate('/quote')}>
          Kembali
        </Button>,
        editable && (
          <Button key="e" onClick={() => navigate(`/quote/update/${id}`)}>
            Ubah
          </Button>
        ),
        editable && (
          <Popconfirm key="d" title="Hapus quote ini?" okText="Hapus" cancelText="Batal" onConfirm={remove}>
            <Button danger>Hapus</Button>
          </Popconfirm>
        ),
      ]}
    >
      {q.approvalStatus === 'pending' && (
        <Alert
          style={{ marginBottom: 12 }}
          type="warning"
          showIcon
          message={`Diskon ${q.discountPercent}% melebihi kewenangan pembuat. Quote belum dapat diterima/dikonversi sebelum disetujui Manager/Owner.`}
          action={
            <Space>
              <Button size="small" type="primary" loading={busy} onClick={approve}>
                Setujui Diskon
              </Button>
              <Button size="small" danger loading={busy} onClick={reject}>
                Tolak Diskon
              </Button>
            </Space>
          }
        />
      )}
      {q.approvalStatus === 'rejected' && (
        <Alert style={{ marginBottom: 12 }} type="error" showIcon message="Diskon Quote ditolak. Ubah Quote lalu ajukan ulang." />
      )}

      <Descriptions bordered size="small" column={{ xs: 1, md: 3 }}>
        <Descriptions.Item label="Status">
          <Tag color={QUOTE_STATUS_COLOR[q.status]}>{q.status}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Persetujuan diskon">
          <Tag color={APPROVAL_COLOR[q.approvalStatus]}>{APPROVAL_LABEL[q.approvalStatus]}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Dibuat oleh">{q.createdBy && `${q.createdBy.name} (${q.createdBy.role})`}</Descriptions.Item>
        <Descriptions.Item label="Tanggal">{dayjs(q.date).format('DD/MM/YYYY')}</Descriptions.Item>
        <Descriptions.Item label="Berlaku s/d">{dayjs(q.expiredDate).format('DD/MM/YYYY')}</Descriptions.Item>
        <Descriptions.Item label="Catatan">{q.notes || '-'}</Descriptions.Item>
      </Descriptions>

      <Table
        style={{ marginTop: 16 }}
        size="small"
        rowKey="_id"
        pagination={false}
        dataSource={q.items}
        columns={[
          { title: 'SKU', dataIndex: 'sku' },
          { title: 'Item', dataIndex: 'itemName' },
          { title: 'Gudang', render: (_, r) => (r.warehouse && r.warehouse.code) || 'Otomatis' },
          { title: 'Qty', dataIndex: 'quantity' },
          { title: 'Harga', dataIndex: 'price', render: money },
          { title: 'Total', dataIndex: 'total', render: money },
        ]}
        summary={() => (
          <>
            <Table.Summary.Row>
              <Table.Summary.Cell colSpan={5} align="right">
                Subtotal
              </Table.Summary.Cell>
              <Table.Summary.Cell>{money(q.subTotal)}</Table.Summary.Cell>
            </Table.Summary.Row>
            <Table.Summary.Row>
              <Table.Summary.Cell colSpan={5} align="right">
                Diskon ({q.discountPercent}%)
              </Table.Summary.Cell>
              <Table.Summary.Cell>- {money(q.discountAmount)}</Table.Summary.Cell>
            </Table.Summary.Row>
            <Table.Summary.Row>
              <Table.Summary.Cell colSpan={5} align="right">
                Pajak ({q.taxRate}%)
              </Table.Summary.Cell>
              <Table.Summary.Cell>{money(q.taxTotal)}</Table.Summary.Cell>
            </Table.Summary.Row>
            <Table.Summary.Row>
              <Table.Summary.Cell colSpan={5} align="right">
                <b>Total</b>
              </Table.Summary.Cell>
              <Table.Summary.Cell>
                <b>{money(q.total)}</b>
              </Table.Summary.Cell>
            </Table.Summary.Row>
          </>
        )}
      />

      <Space wrap style={{ marginTop: 16 }}>
        <Button onClick={checkAvailability}>Cek Ketersediaan Stok</Button>
        {['draft', 'pending'].includes(q.status) && (
          <Button loading={busy} onClick={() => setStatus('sent')}>
            Tandai Terkirim
          </Button>
        )}
        {['draft', 'pending', 'sent'].includes(q.status) && (
          <>
            <Button type="primary" loading={busy} onClick={() => setStatus('accepted')}>
              Pelanggan Menerima
            </Button>
            <Button danger loading={busy} onClick={() => setStatus('declined')}>
              Pelanggan Menolak
            </Button>
          </>
        )}
        {q.status === 'accepted' && (
          <Button type="primary" loading={busy} onClick={() => convert('strict')}>
            Konversi ke Sales Order & Reservasi Stok
          </Button>
        )}
        {q.status === 'converted' && (
          <Button onClick={() => navigate('/salesorder')}>Lihat Sales Order</Button>
        )}
      </Space>

      {avail && (
        <div style={{ marginTop: 16 }}>
          {avail.map((r) => (
            <Alert
              key={r.sku}
              style={{ marginBottom: 6 }}
              type={r.sufficient ? 'success' : 'error'}
              showIcon
              message={`${r.sku}: diminta ${r.requested}, total tersedia ${r.totalAvailable}`}
              description={r.warehouses.map((w) => `${w.code}: ${w.available}`).join(' | ')}
            />
          ))}
        </div>
      )}

      <Modal
        open={!!shortage}
        title="Stok tidak mencukupi"
        onCancel={() => setShortage(null)}
        footer={[
          <Button key="c" onClick={() => setShortage(null)}>
            Batal
          </Button>,
          <Button key="t" loading={busy} onClick={() => convert('transfer')}>
            Transfer dari Gudang Lain
          </Button>,
          <Button key="p" type="primary" loading={busy} onClick={() => convert('partial')}>
            Penuhi Sebagian (Backorder)
          </Button>,
        ]}
        width={720}
      >
        {shortage && (
          <>
            <Alert type="warning" showIcon message={shortage.message} style={{ marginBottom: 12 }} />
            <Table
              size="small"
              rowKey="sku"
              pagination={false}
              dataSource={shortage.rows}
              columns={[
                { title: 'SKU', dataIndex: 'sku' },
                { title: 'Diminta', dataIndex: 'requested' },
                { title: 'Tersedia di gudang', dataIndex: 'availableAtWarehouse' },
                { title: 'Kurang', dataIndex: 'short' },
                {
                  title: 'Gudang lain',
                  render: (_, r) => (r.otherWarehouses || []).map((w) => `${w.code}: ${w.available}`).join(' | '),
                },
              ]}
            />
          </>
        )}
      </Modal>
    </PageShell>
  );
}
