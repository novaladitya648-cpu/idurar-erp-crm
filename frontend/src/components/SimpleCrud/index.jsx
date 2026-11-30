import { useCallback, useEffect, useState } from 'react';
import { Button, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, message } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { del, errMsg, get, patch, post } from '@/services/api';

/**
 * CRUD generik untuk entitas sederhana.
 * fields: [{ name, label, type: 'text'|'number'|'switch'|'textarea'|'select', required, options, min, max, step }]
 * columns: kolom antd (tanpa kolom aksi)
 */
export default function SimpleCrud({ entity, singular = 'Data', columns, fields, canEdit = true, sortBy = 'created' }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(
    async (p = page) => {
      setLoading(true);
      try {
        const r = await get(`${entity}/list`, { page: p, items: 10, sortBy, sortValue: -1 });
        setRows(Array.isArray(r.result) ? r.result : []);
        setTotal((r.pagination && r.pagination.count) || 0);
      } catch (e) {
        message.error(errMsg(e));
      } finally {
        setLoading(false);
      }
    },
    [entity, page, sortBy]
  );

  useEffect(() => {
    load(page);
  }, [load, page]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    const init = {};
    fields.forEach((f) => {
      if (f.type === 'switch') init[f.name] = f.defaultValue !== undefined ? f.defaultValue : true;
      if (f.defaultValue !== undefined && f.type !== 'switch') init[f.name] = f.defaultValue;
    });
    form.setFieldsValue(init);
    setOpen(true);
  };

  const openEdit = (record) => {
    setEditing(record);
    form.resetFields();
    const v = {};
    fields.forEach((f) => {
      v[f.name] = record[f.name];
    });
    form.setFieldsValue(v);
    setOpen(true);
  };

  const submit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const r = editing
        ? await patch(`${entity}/update/${editing._id}`, values)
        : await post(`${entity}/create`, values);
      if (r.success === false) throw new Error(r.message);
      message.success(r.message || 'Tersimpan');
      setOpen(false);
      load(page);
    } catch (e) {
      if (e && e.errorFields) return;
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (record) => {
    try {
      const r = await del(`${entity}/delete/${record._id}`);
      if (r.success === false) throw new Error(r.message);
      message.success(r.message || 'Terhapus');
      load(page);
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const actionColumn = canEdit
    ? [
        {
          title: 'Aksi',
          key: 'actions',
          width: 120,
          render: (_, record) => (
            <Space>
              <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
              <Popconfirm title={`Hapus ${singular} ini?`} okText="Hapus" cancelText="Batal" onConfirm={() => remove(record)}>
                <Button size="small" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            </Space>
          ),
        },
      ]
    : [];

  const renderField = (f) => {
    const rules = f.required ? [{ required: true, message: `${f.label} wajib diisi` }] : [];
    let input;
    if (f.type === 'number') {
      input = <InputNumber style={{ width: '100%' }} min={f.min} max={f.max} step={f.step} />;
    } else if (f.type === 'textarea') {
      input = <Input.TextArea rows={3} />;
    } else if (f.type === 'select') {
      input = <Select options={f.options} />;
    } else if (f.type === 'switch') {
      return (
        <Form.Item key={f.name} name={f.name} label={f.label} valuePropName="checked">
          <Switch />
        </Form.Item>
      );
    } else {
      input = <Input />;
    }
    return (
      <Form.Item key={f.name} name={f.name} label={f.label} rules={rules}>
        {input}
      </Form.Item>
    );
  };

  return (
    <>
      <Space style={{ marginBottom: 12 }}>
        {canEdit && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Tambah {singular}
          </Button>
        )}
        <Button icon={<ReloadOutlined />} onClick={() => load(page)}>
          Muat Ulang
        </Button>
      </Space>
      <Table
        rowKey="_id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={[...columns, ...actionColumn]}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, pageSize: 10, total, showSizeChanger: false, onChange: (p) => setPage(p) }}
      />
      <Modal
        title={editing ? `Ubah ${singular}` : `Tambah ${singular}`}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={submit}
        confirmLoading={saving}
        okText="Simpan"
        cancelText="Batal"
        forceRender
      >
        <Form form={form} layout="vertical">
          {fields.map(renderField)}
        </Form>
      </Modal>
    </>
  );
}
