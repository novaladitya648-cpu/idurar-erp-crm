import { Tabs, Tag } from 'antd';
import PageShell from '@/components/PageShell';
import SimpleCrud from '@/components/SimpleCrud';
import { useMoney } from '@/settings';

export default function MasterData() {
  const { moneyFormatter } = useMoney();
  const money = (v) => moneyFormatter({ amount: v || 0 });
  const active = (v) => <Tag color={v ? 'green' : 'default'}>{v ? 'Aktif' : 'Nonaktif'}</Tag>;

  const items = [
    {
      key: 'product',
      label: 'Produk',
      children: (
        <SimpleCrud
          entity="product"
          singular="Produk"
          columns={[
            { title: 'SKU', dataIndex: 'sku' },
            { title: 'Nama', dataIndex: 'name' },
            { title: 'Kategori', dataIndex: 'category' },
            { title: 'Satuan', dataIndex: 'unit' },
            { title: 'HPP', dataIndex: 'costPrice', render: money },
            { title: 'Harga Jual', dataIndex: 'sellingPrice', render: money },
            { title: 'Min. Stok', dataIndex: 'minStock' },
            { title: 'Status', dataIndex: 'enabled', render: active },
          ]}
          fields={[
            { name: 'sku', label: 'SKU', type: 'text', required: true },
            { name: 'name', label: 'Nama Produk', type: 'text', required: true },
            { name: 'category', label: 'Kategori', type: 'text' },
            { name: 'unit', label: 'Satuan', type: 'text', defaultValue: 'Unit' },
            { name: 'costPrice', label: 'Harga Pokok (HPP)', type: 'number', required: true, min: 0 },
            { name: 'sellingPrice', label: 'Harga Jual', type: 'number', required: true, min: 0 },
            { name: 'minStock', label: 'Stok Minimum', type: 'number', min: 0, defaultValue: 5 },
            { name: 'description', label: 'Deskripsi', type: 'textarea' },
            { name: 'enabled', label: 'Aktif', type: 'switch', defaultValue: true },
          ]}
        />
      ),
    },
    {
      key: 'warehouse',
      label: 'Gudang',
      children: (
        <SimpleCrud
          entity="warehouse"
          singular="Gudang"
          columns={[
            { title: 'Kode', dataIndex: 'code' },
            { title: 'Nama', dataIndex: 'name' },
            { title: 'Kota', dataIndex: 'city' },
            { title: 'PIC', dataIndex: 'picName' },
            { title: 'Telepon', dataIndex: 'phone' },
            { title: 'Status', dataIndex: 'enabled', render: active },
          ]}
          fields={[
            { name: 'code', label: 'Kode Gudang', type: 'text', required: true },
            { name: 'name', label: 'Nama Gudang', type: 'text', required: true },
            { name: 'city', label: 'Kota', type: 'text', required: true },
            { name: 'address', label: 'Alamat', type: 'textarea' },
            { name: 'picName', label: 'Penanggung Jawab', type: 'text' },
            { name: 'phone', label: 'Telepon', type: 'text' },
            { name: 'enabled', label: 'Aktif', type: 'switch', defaultValue: true },
          ]}
        />
      ),
    },
    {
      key: 'supplier',
      label: 'Pemasok',
      children: (
        <SimpleCrud
          entity="supplier"
          singular="Pemasok"
          columns={[
            { title: 'Kode', dataIndex: 'code' },
            { title: 'Nama', dataIndex: 'name' },
            { title: 'Kontak', dataIndex: 'contactPerson' },
            { title: 'Telepon', dataIndex: 'phone' },
            { title: 'Email', dataIndex: 'email' },
            { title: 'Lead Time (hari)', dataIndex: 'leadTimeDays' },
            { title: 'Status', dataIndex: 'enabled', render: active },
          ]}
          fields={[
            { name: 'code', label: 'Kode Pemasok', type: 'text', required: true },
            { name: 'name', label: 'Nama Pemasok', type: 'text', required: true },
            { name: 'contactPerson', label: 'Kontak', type: 'text' },
            { name: 'phone', label: 'Telepon', type: 'text' },
            { name: 'email', label: 'Email', type: 'text' },
            { name: 'address', label: 'Alamat', type: 'textarea' },
            { name: 'leadTimeDays', label: 'Lead Time (hari)', type: 'number', min: 0, defaultValue: 3 },
            { name: 'enabled', label: 'Aktif', type: 'switch', defaultValue: true },
          ]}
        />
      ),
    },
  ];

  return (
    <PageShell title="Master Data" subtitle="Kelola produk, gudang, dan pemasok. Pelanggan ada di menu Customers.">
      <Tabs items={items} destroyInactiveTabPane />
    </PageShell>
  );
}
