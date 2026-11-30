import { Layout, Space, Typography } from 'antd';

const { Content } = Layout;
const { Title, Text } = Typography;

export default function PageShell({ title, subtitle, extra, children, maxWidth = 1200 }) {
  return (
    <Content
      className="whiteBox shadow layoutPadding"
      style={{ margin: '30px auto', width: '100%', maxWidth, minHeight: 600 }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0 }}>
            {title}
          </Title>
          {subtitle && <Text type="secondary">{subtitle}</Text>}
        </div>
        {extra && <Space wrap>{extra}</Space>}
      </div>
      {children}
    </Content>
  );
}
