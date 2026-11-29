import { Tag } from 'antd';
import PageShell from '@/components/PageShell';
import SimpleCrud from '@/components/SimpleCrud';

export default function PaymentMode() {
  return (
    <PageShell title="Metode Pembayaran" subtitle="Dipakai saat mencatat pembayaran invoice (data tersimpan di database).">
      <SimpleCrud
        entity="paymentmode"
        singular="Metode Pembayaran"
        columns={[
          { title: 'Nama', dataIndex: 'name' },
          { title: 'Deskripsi', dataIndex: 'description' },
          { title: 'Default', dataIndex: 'isDefault', render: (v) => (v ? <Tag color="blue">Default</Tag> : '-') },
          { title: 'Status', dataIndex: 'enabled', render: (v) => <Tag color={v ? 'green' : 'default'}>{v ? 'Aktif' : 'Nonaktif'}</Tag> },
        ]}
        fields={[
          { name: 'name', label: 'Nama', type: 'text', required: true },
          { name: 'description', label: 'Deskripsi', type: 'textarea' },
          { name: 'ref', label: 'Referensi', type: 'text' },
          { name: 'isDefault', label: 'Jadikan default', type: 'switch', defaultValue: false },
          { name: 'enabled', label: 'Aktif', type: 'switch', defaultValue: true },
        ]}
      />
    </PageShell>
  );
}
