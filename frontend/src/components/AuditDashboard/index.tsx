import React, { useState, useEffect, useCallback } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  Card,
  Row,
  Col,
  Statistic,
  Input,
  Select,
  DatePicker,
  Form,
  Progress,
  Descriptions,
  Modal,
  Tooltip,
  message,
  Tabs,
  List,
} from 'antd';
import {
  DownloadOutlined,
  SearchOutlined,
  EyeOutlined,
  SafetyCertificateOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { approvalApi } from '../../services/api';
import type {
  AuditLogEntry,
  AuditLogQueryResult,
  ApprovalStats,
  SLAStats,
  RiskLevel,
  AuditLogQuery,
} from '../../types';

const { RangePicker } = DatePicker;
const { Option } = Select;
const { TabPane } = Tabs;

const actionLabelMap: Record<string, string> = {
  create_approval: '创建审批',
  approval_approve: '审批通过',
  approval_reject: '审批拒绝',
  approval_cancelled: '取消审批',
  approval_expired: '审批过期',
  execute_approved: '执行已审批任务',
  task_aborted: '中止任务',
};

const riskColorMap: Record<RiskLevel, string> = {
  low: 'green',
  medium: 'gold',
  high: 'orange',
  critical: 'red',
};

const riskLabelMap: Record<RiskLevel, string> = {
  low: '低',
  medium: '中',
  high: '高',
  critical: '极高',
};

const AuditDashboard: React.FC = () => {
  const [queryResult, setQueryResult] = useState<AuditLogQueryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();
  const [stats, setStats] = useState<ApprovalStats | null>(null);
  const [slaStats, setSlaStats] = useState<SLAStats | null>(null);
  const [detailModal, setDetailModal] = useState<{ open: boolean; log: AuditLogEntry | null }>({
    open: false,
    log: null,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const loadStats = useCallback(async () => {
    try {
      const [s1, s2] = await Promise.all([
        approvalApi.getStats(30),
        approvalApi.getSLAStats(30),
      ]);
      setStats(s1);
      setSlaStats(s2);
    } catch (e) {}
  }, []);

  const handleSearch = useCallback(async (values: any) => {
    setLoading(true);
    try {
      const query: AuditLogQuery = {
        page,
        page_size: pageSize,
        requester: values.requester || undefined,
        keyword: values.keyword || undefined,
        risk_level: values.risk_level || undefined,
        approval_status: values.approval_status || undefined,
      };
      if (values.date_range && values.date_range.length === 2) {
        query.start_time = values.date_range[0]?.toISOString();
        query.end_time = values.date_range[1]?.toISOString();
      }
      const result = await approvalApi.queryAudit(query);
      setQueryResult(result);
    } catch (e: any) {
      message.error('查询失败');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  const handleExport = async () => {
    try {
      const values = form.getFieldsValue();
      const query: AuditLogQuery = {
        page: 1,
        page_size: 10000,
        requester: values.requester || undefined,
        keyword: values.keyword || undefined,
        risk_level: values.risk_level || undefined,
        approval_status: values.approval_status || undefined,
      };
      if (values.date_range && values.date_range.length === 2) {
        query.start_time = values.date_range[0]?.toISOString();
        query.end_time = values.date_range[1]?.toISOString();
      }
      const blob = await approvalApi.exportAudit(query) as unknown as Blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit_logs_${dayjs().format('YYYYMMDD_HHmmss')}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      message.success('导出成功');
    } catch (e: any) {
      message.error('导出失败');
    }
  };

  useEffect(() => {
    loadStats();
    handleSearch(form.getFieldsValue());
  }, [loadStats, handleSearch, page, pageSize]);

  const columns = [
    {
      title: '时间',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 170,
      render: (v: string) => dayjs(v).format('YYYY-MM-DD HH:mm:ss'),
      sorter: (a: AuditLogEntry, b: AuditLogEntry) =>
        dayjs(a.timestamp).valueOf() - dayjs(b.timestamp).valueOf(),
    },
    {
      title: '操作人',
      dataIndex: 'requester',
      key: 'requester',
      width: 100,
    },
    {
      title: '操作',
      dataIndex: 'action',
      key: 'action',
      width: 130,
      render: (v: string) => actionLabelMap[v] || v,
    },
    {
      title: '命令预览',
      dataIndex: 'command_preview',
      key: 'command_preview',
      ellipsis: true,
      render: (v: string) => (
        <Tooltip title={v}>
          <code style={{ fontSize: 12 }}>{v}</code>
        </Tooltip>
      ),
    },
    {
      title: '风险等级',
      dataIndex: 'risk_level',
      key: 'risk_level',
      width: 100,
      render: (v: RiskLevel) => (
        <Tag color={riskColorMap[v]}>{riskLabelMap[v]}</Tag>
      ),
    },
    {
      title: '风险评分',
      dataIndex: 'risk_score',
      key: 'risk_score',
      width: 80,
    },
    {
      title: '审批状态',
      dataIndex: 'approval_status',
      key: 'approval_status',
      width: 120,
      render: (v: string | null) => v ? <Tag>{v}</Tag> : '-',
    },
    {
      title: '执行状态',
      dataIndex: 'execution_status',
      key: 'execution_status',
      width: 100,
      render: (v: string | null) => v ? <Tag>{v}</Tag> : '-',
    },
    {
      title: '服务器',
      dataIndex: 'server_names',
      key: 'server_names',
      width: 120,
      render: (v: string[]) => v.length > 0 ? `${v.length}台` : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 80,
      fixed: 'right' as const,
      render: (_: any, record: AuditLogEntry) => (
        <Button
          size="small"
          icon={<EyeOutlined />}
          onClick={() => setDetailModal({ open: true, log: record })}
        >
          详情
        </Button>
      ),
    },
  ];

  const formatSeconds = (s: number) => {
    if (s < 60) return `${Math.round(s)}秒`;
    if (s < 3600) return `${Math.round(s / 60)}分钟`;
    return `${(s / 3600).toFixed(1)}小时`;
  };

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Tabs defaultActiveKey="stats">
        <TabPane
          tab={
            <span>
              <SafetyCertificateOutlined />
              审批统计
            </span>
          }
          key="stats"
        >
          <Row gutter={16}>
            <Col span={4}>
              <Card>
                <Statistic title="总审批请求" value={stats?.total_requests || 0} prefix={<FileTextOutlined />} />
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <Statistic
                  title="待审批"
                  value={stats?.pending || 0}
                  valueStyle={{ color: '#faad14' }}
                  prefix={<ClockCircleOutlined />}
                />
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <Statistic
                  title="已通过"
                  value={stats?.approved || 0}
                  valueStyle={{ color: '#52c41a' }}
                  prefix={<CheckCircleOutlined />}
                />
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <Statistic
                  title="已拒绝"
                  value={stats?.rejected || 0}
                  valueStyle={{ color: '#ff4d4f' }}
                  prefix={<ExclamationCircleOutlined />}
                />
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <Statistic
                  title="已过期"
                  value={stats?.expired || 0}
                  valueStyle={{ color: '#999' }}
                />
              </Card>
            </Col>
            <Col span={4}>
              <Card>
                <Statistic
                  title="平均审批时长"
                  value={formatSeconds(stats?.avg_approval_time_seconds || 0)}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={16} style={{ marginTop: 16 }}>
            <Col span={12}>
              <Card title="风险等级分布">
                <List
                  dataSource={Object.entries(stats?.by_risk_level || {})}
                  renderItem={([level, count]) => (
                    <List.Item>
                      <Space style={{ width: '100%' }}>
                        <Tag color={riskColorMap[level as RiskLevel]} style={{ width: 60 }}>
                          {riskLabelMap[level as RiskLevel]}
                        </Tag>
                        <Progress
                          percent={Math.round((count / (stats?.total_requests || 1)) * 100)}
                          size="small"
                          style={{ flex: 1 }}
                        />
                        <span style={{ width: 60, textAlign: 'right' }}>{count} 件</span>
                      </Space>
                    </List.Item>
                  )}
                />
              </Card>
            </Col>
            <Col span={12}>
              <Card title="SLA时效监控">
                <Space direction="vertical" style={{ width: '100%' }}>
                  <Descriptions column={2} size="small" bordered>
                    <Descriptions.Item label="审批总数">{slaStats?.total_approvals || 0}</Descriptions.Item>
                    <Descriptions.Item label="按时完成">{slaStats?.on_time || 0}</Descriptions.Item>
                    <Descriptions.Item label="SLA违规">{slaStats?.breached || 0}</Descriptions.Item>
                    <Descriptions.Item label="违规率">
                      <Tag color={(slaStats?.breach_rate || 0) > 10 ? 'red' : 'green'}>
                        {slaStats?.breach_rate || 0}%
                      </Tag>
                    </Descriptions.Item>
                  </Descriptions>
                  <Descriptions column={2} size="small" bordered title="响应时间统计">
                    <Descriptions.Item label="平均">{formatSeconds(slaStats?.avg_response_time_seconds || 0)}</Descriptions.Item>
                    <Descriptions.Item label="P50">{formatSeconds(slaStats?.p50_response_time_seconds || 0)}</Descriptions.Item>
                    <Descriptions.Item label="P95">{formatSeconds(slaStats?.p95_response_time_seconds || 0)}</Descriptions.Item>
                    <Descriptions.Item label="P99">{formatSeconds(slaStats?.p99_response_time_seconds || 0)}</Descriptions.Item>
                  </Descriptions>
                  {slaStats?.by_role && Object.keys(slaStats.by_role).length > 0 && (
                    <div>
                      <div style={{ fontWeight: 'bold', marginBottom: 8 }}>按角色统计：</div>
                      <List
                        size="small"
                        bordered
                        dataSource={Object.entries(slaStats.by_role)}
                        renderItem={([role, data]) => (
                          <List.Item>
                            <Space style={{ width: '100%' }}>
                              <Tag style={{ width: 100 }}>
                                {role === 'supervisor' ? '主管' : role === 'security_officer' ? '安全员' : '管理员'}
                              </Tag>
                              <span>处理: {data.count} 件</span>
                              <span>平均: {formatSeconds(data.avg)}</span>
                              <span>P95: {formatSeconds(data.p95)}</span>
                            </Space>
                          </List.Item>
                        )}
                      />
                    </div>
                  )}
                </Space>
              </Card>
            </Col>
          </Row>

          {stats?.daily_stats && stats.daily_stats.length > 0 && (
            <Card title="近7日审批趋势" style={{ marginTop: 16 }}>
              <List
                dataSource={stats.daily_stats.slice(-7)}
                renderItem={(item: any) => (
                  <List.Item>
                    <Space style={{ width: '100%' }}>
                      <span style={{ width: 100 }}>{item.date}</span>
                      <Progress
                        percent={item.total > 0 ? Math.round((item.approved / item.total) * 100) : 0}
                        size="small"
                        style={{ flex: 1 }}
                        format={() => `${item.approved}/${item.total} 通过`}
                      />
                      {item.rejected > 0 && <Tag color="red">拒绝 {item.rejected}</Tag>}
                    </Space>
                  </List.Item>
                )}
              />
            </Card>
          )}
        </TabPane>

        <TabPane
          tab={
            <span>
              <SearchOutlined />
              审计日志
            </span>
          }
          key="logs"
        >
          <Card>
            <Form form={form} layout="inline" onFinish={handleSearch} style={{ marginBottom: 16 }}>
              <Form.Item name="requester" label="操作人">
                <Input placeholder="输入操作人" style={{ width: 150 }} allowClear />
              </Form.Item>
              <Form.Item name="keyword" label="关键字">
                <Input placeholder="命令/输出关键字" style={{ width: 180 }} allowClear />
              </Form.Item>
              <Form.Item name="risk_level" label="风险等级">
                <Select placeholder="全部" style={{ width: 120 }} allowClear>
                  <Option value="low">低</Option>
                  <Option value="medium">中</Option>
                  <Option value="high">高</Option>
                  <Option value="critical">极高</Option>
                </Select>
              </Form.Item>
              <Form.Item name="approval_status" label="审批状态">
                <Select placeholder="全部" style={{ width: 120 }} allowClear>
                  <Option value="pending">待审批</Option>
                  <Option value="approved">已通过</Option>
                  <Option value="rejected">已拒绝</Option>
                  <Option value="cancelled">已取消</Option>
                </Select>
              </Form.Item>
              <Form.Item name="date_range" label="时间范围">
                <RangePicker showTime />
              </Form.Item>
              <Form.Item>
                <Space>
                  <Button type="primary" icon={<SearchOutlined />} htmlType="submit">
                    查询
                  </Button>
                  <Button onClick={() => { form.resetFields(); handleSearch({}); }}>
                    重置
                  </Button>
                  <Button icon={<DownloadOutlined />} onClick={handleExport}>
                    导出CSV
                  </Button>
                </Space>
              </Form.Item>
            </Form>

            <Table
              rowKey="id"
              columns={columns}
              dataSource={queryResult?.results || []}
              loading={loading}
              scroll={{ x: 1400 }}
              pagination={{
                current: page,
                pageSize,
                total: queryResult?.total || 0,
                showSizeChanger: true,
                onChange: (p, ps) => { setPage(p); setPageSize(ps); },
                showTotal: (total) => `共 ${total} 条记录`,
              }}
            />
          </Card>
        </TabPane>
      </Tabs>

      <Modal
        title="审计日志详情"
        open={detailModal.open}
        onCancel={() => setDetailModal({ open: false, log: null })}
        footer={[
          <Button key="close" onClick={() => setDetailModal({ open: false, log: null })}>
            关闭
          </Button>,
        ]}
        width={720}
      >
        {detailModal.log && (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <Descriptions column={2} bordered size="small">
              <Descriptions.Item label="时间">
                {dayjs(detailModal.log.timestamp).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
              <Descriptions.Item label="操作人">{detailModal.log.requester}</Descriptions.Item>
              <Descriptions.Item label="操作">
                {actionLabelMap[detailModal.log.action] || detailModal.log.action}
              </Descriptions.Item>
              <Descriptions.Item label="目标类型">{detailModal.log.target_type}</Descriptions.Item>
              <Descriptions.Item label="风险等级">
                <Tag color={riskColorMap[detailModal.log.risk_level]}>
                  {riskLabelMap[detailModal.log.risk_level]} ({detailModal.log.risk_score}分)
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="审批状态">
                {detailModal.log.approval_status || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="执行状态">
                {detailModal.log.execution_status || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="退出码">
                {detailModal.log.exit_code !== null ? detailModal.log.exit_code : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="影响服务器" span={2}>
                {detailModal.log.server_names.join(', ') || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="命令内容" span={2}>
                <pre style={{
                  background: '#f5f5f5',
                  padding: 8,
                  borderRadius: 4,
                  margin: 0,
                  fontSize: 12,
                  maxHeight: 120,
                  overflow: 'auto',
                }}>
                  {detailModal.log.command_preview}
                </pre>
              </Descriptions.Item>
              {detailModal.log.output_preview && (
                <Descriptions.Item label="输出预览" span={2}>
                  <pre style={{
                    background: '#f0f5ff',
                    padding: 8,
                    borderRadius: 4,
                    margin: 0,
                    fontSize: 12,
                    maxHeight: 120,
                    overflow: 'auto',
                  }}>
                    {detailModal.log.output_preview}
                  </pre>
                </Descriptions.Item>
              )}
            </Descriptions>
          </Space>
        )}
      </Modal>
    </Space>
  );
};

export default AuditDashboard;
