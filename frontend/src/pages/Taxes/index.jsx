import { Tag } from 'antd';
import PageShell from '@/components/PageShell';
import SimpleCrud from '@/components/SimpleCrud';

export default function Taxes() {
  return (
    <PageShell title="Pajak" subtitle="Daftar pajak yang dipakai pada Quote dan Invoice (data tersimpan di database).">
      <SimpleCrud
        entity="taxes"
        singular="Pajak"
        columns={[
          { title: 'Nama Pajak', dataIndex: 'taxName' },
          { title: 'Nilai (%)', dataIndex: 'taxValue', render: (v) => `${v}%` },
          { title: 'Default', dataIndex: 'isDefault', render: (v) => (v ? <Tag color="blue">Default</Tag> : '-') },
          { title: 'Status', dataIndex: 'enabled', render: (v) => <Tag color={v ? 'green' : 'default'}>{v ? 'Aktif' : 'Nonaktif'}</Tag> },
        ]}
        fields={[
          { name: 'taxName', label: 'Nama Pajak', type: 'text', required: true },
          { name: 'taxValue', label: 'Nilai Pajak (%)', type: 'number', required: true, min: 0, max: 100 },
          { name: 'isDefault', label: 'Jadikan default', type: 'switch', defaultValue: false },
          { name: 'enabled', label: 'Aktif', type: 'switch', defaultValue: true },
        ]}
      />
    </PageShell>
  );
}
