import React, { useState, useEffect, useCallback } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Select,
  Descriptions,
  List,
  message,
  Card,
  Row,
  Col,
  Statistic,
  Progress,
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  UserOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { approvalApi } from '../../services/api';
import type {
  ApprovalRequest,
  ApprovalStatus,
  ApproverRole,
  RiskLevel,
} from '../../types';

const { TextArea } = Input;
const { Option } = Select;

const statusColorMap: Record<ApprovalStatus, string> = {
  pending: 'gold',
  approved: 'green',
  rejected: 'red',
  escalated: 'orange',
  expired: 'default',
  cancelled: 'gray',
};

const statusLabelMap: Record<ApprovalStatus, string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已拒绝',
  escalated: '已升级',
  expired: '已过期',
  cancelled: '已取消',
};

const roleLabelMap: Record<ApproverRole, string> = {
  supervisor: '主管',
  security_officer: '安全员',
  admin: '管理员',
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

const ApprovalCenter: React.FC = () => {
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailModal, setDetailModal] = useState<{ open: boolean; approval: ApprovalRequest | null }>({
    open: false,
    approval: null,
  });
  const [actionModal, setActionModal] = useState<{
    open: boolean;
    approval: ApprovalRequest | null;
    action: ApprovalStatus;
  }>({ open: false, approval: null, action: 'approved' });
  const [form] = Form.useForm();
  const [currentUser, setCurrentUser] = useState<string>(localStorage.getItem('currentUser') || 'user1');
  const [currentRole, setCurrentRole] = useState<ApproverRole>('supervisor');
  const [stats, setStats] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState<ApprovalStatus | 'all'>('all');
  const [filterMine, setFilterMine] = useState(true);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (filterStatus !== 'all') {
        params.status = filterStatus;
      }
      if (filterMine) {
        params.role = currentRole;
      }
      const data = await approvalApi.list(params);
      setApprovals(data);
    } catch (e: any) {
      message.error('加载审批列表失败');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterMine, currentRole]);

  const loadStats = useCallback(async () => {
    try {
      const data = await approvalApi.getStats(7);
      setStats(data);
    } catch (e) {}
  }, []);

  useEffect(() => {
    loadApprovals();
    loadStats();
    const timer = setInterval(loadApprovals, 30000);
    return () => clearInterval(timer);
  }, [loadApprovals, loadStats]);

  const handleAction = async (values: any) => {
    if (!actionModal.approval) return;
    try {
      await approvalApi.action({
        approval_id: actionModal.approval.id,
        approver: currentUser,
        role: currentRole,
        action: actionModal.action,
        comment: values.comment,
      });
      message.success(actionModal.action === 'approved' ? '已通过审批' : '已拒绝审批');
      setActionModal({ open: false, approval: null, action: 'approved' });
      form.resetFields();
      loadApprovals();
      loadStats();
    } catch (e: any) {
      message.error(e.response?.data?.detail || '操作失败');
    }
  };

  const handleCancelApproval = async (approval: ApprovalRequest) => {
    Modal.confirm({
      title: '确认取消审批',
      content: '取消后此审批将不再处理，确定吗？',
      okText: '确认取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await approvalApi.cancel(approval.id, currentUser, '用户主动取消');
          message.success('已取消审批');
          loadApprovals();
        } catch (e: any) {
          message.error(e.response?.data?.detail || '取消失败');
        }
      },
    });
  };

  const columns = [
    {
      title: '审批ID',
      dataIndex: 'id',
      key: 'id',
      width: 140,
      render: (v: string) => <code style={{ fontSize: 12 }}>{v.slice(0, 12)}...</code>,
    },
    {
      title: '申请人',
      dataIndex: 'requester',
      key: 'requester',
      width: 100,
    },
    {
      title: '类型',
      dataIndex: 'task_type',
      key: 'task_type',
      width: 80,
      render: (v: string) => <Tag>{v === 'command' ? '命令' : '脚本'}</Tag>,
    },
    {
      title: '命令/脚本',
      dataIndex: 'command',
      key: 'command',
      ellipsis: true,
      render: (v: string, record: ApprovalRequest) => (
        <span style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {record.script_name ? `${record.interpreter} ${record.script_name}` : v}
        </span>
      ),
    },
    {
      title: '风险等级',
      dataIndex: ['risk_assessment', 'level'],
      key: 'risk_level',
      width: 100,
      render: (v: RiskLevel) => (
        <Tag color={riskColorMap[v]} icon={v === 'critical' ? <ThunderboltOutlined /> : undefined}>
          {riskLabelMap[v]} ({v === 'low' ? 'L' : v === 'medium' ? 'M' : v === 'high' ? 'H' : 'C'})
        </Tag>
      ),
    },
    {
      title: '影响服务器',
      dataIndex: 'server_names',
      key: 'server_names',
      width: 140,
      render: (v: string[]) => `${v.length} 台`,
    },
    {
      title: '审批进度',
      key: 'progress',
      width: 160,
      render: (_: any, record: ApprovalRequest) => {
        const done = record.approval_steps.filter(s => s.status === 'approved').length;
        const total = record.approval_steps.length;
        return (
          <Space>
            <Progress percent={Math.round((done / total) * 100)} size="small" />
            <span style={{ fontSize: 12 }}>{done}/{total}</span>
          </Space>
        );
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (v: ApprovalStatus) => (
        <Tag color={statusColorMap[v]}>{statusLabelMap[v]}</Tag>
      ),
    },
    {
      title: '申请时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 160,
      render: (v: string) => dayjs(v).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 200,
      fixed: 'right' as const,
      render: (_: any, record: ApprovalRequest) => {
        const isMyTurn = record.status === 'pending' && (
          record.approval_type === 'parallel'
            ? record.approval_steps.some(s => s.role === currentRole && s.status === 'pending')
            : record.approval_steps[record.current_step_index]?.role === currentRole
        );
        return (
          <Space size="small">
            <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailModal({ open: true, approval: record })}>
              详情
            </Button>
            {isMyTurn && (
              <>
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckOutlined />}
                  onClick={() => setActionModal({ open: true, approval: record, action: 'approved' })}
                >
                  通过
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<CloseOutlined />}
                  onClick={() => setActionModal({ open: true, approval: record, action: 'rejected' })}
                >
                  拒绝
                </Button>
              </>
            )}
            {record.requester === currentUser && record.status === 'pending' && (
              <Button
                size="small"
                onClick={() => handleCancelApproval(record)}
              >
                取消
              </Button>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Row gutter={16}>
        <Col span={6}>
          <Card>
            <Statistic
              title="待审批"
              value={stats?.pending || 0}
              valueStyle={{ color: '#faad14' }}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="已通过"
              value={stats?.approved || 0}
              valueStyle={{ color: '#52c41a' }}
              prefix={<CheckOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="已拒绝"
              value={stats?.rejected || 0}
              valueStyle={{ color: '#ff4d4f' }}
              prefix={<CloseOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="SLA违规率"
              value={stats?.sla_breach_rate || 0}
              precision={2}
              suffix="%"
              valueStyle={{ color: (stats?.sla_breach_rate || 0) > 10 ? '#ff4d4f' : '#52c41a' }}
              prefix={<SafetyCertificateOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <Space>
            <span>当前用户:</span>
            <Input
              value={currentUser}
              onChange={e => {
                setCurrentUser(e.target.value);
                localStorage.setItem('currentUser', e.target.value);
              }}
              style={{ width: 120 }}
              prefix={<UserOutlined />}
            />
          </Space>
          <Space>
            <span>角色:</span>
            <Select value={currentRole} onChange={setCurrentRole} style={{ width: 140 }}>
              <Option value="supervisor">主管</Option>
              <Option value="security_officer">安全员</Option>
              <Option value="admin">管理员</Option>
            </Select>
          </Space>
          <Select
            value={filterStatus}
            onChange={setFilterStatus}
            style={{ width: 140 }}
          >
            <Option value="all">全部状态</Option>
            <Option value="pending">待审批</Option>
            <Option value="approved">已通过</Option>
            <Option value="rejected">已拒绝</Option>
            <Option value="expired">已过期</Option>
            <Option value="cancelled">已取消</Option>
          </Select>
          <Button
            type={filterMine ? 'primary' : 'default'}
            onClick={() => setFilterMine(!filterMine)}
          >
            {filterMine ? '只看我待审批的' : '显示全部'}
          </Button>
          <Button onClick={loadApprovals}>刷新</Button>
        </Space>

        <Table
          rowKey="id"
          columns={columns}
          dataSource={approvals}
          loading={loading}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1400 }}
        />
      </Card>

      <Modal
        title="审批详情"
        open={detailModal.open}
        onCancel={() => setDetailModal({ open: false, approval: null })}
        footer={[
          <Button key="close" onClick={() => setDetailModal({ open: false, approval: null })}>
            关闭
          </Button>,
        ]}
        width={720}
      >
        {detailModal.approval && (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <Descriptions column={2} bordered size="small">
              <Descriptions.Item label="审批ID">
                <code>{detailModal.approval.id}</code>
              </Descriptions.Item>
              <Descriptions.Item label="状态">
                <Tag color={statusColorMap[detailModal.approval.status]}>
                  {statusLabelMap[detailModal.approval.status]}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="申请人">{detailModal.approval.requester}</Descriptions.Item>
              <Descriptions.Item label="申请时间">
                {dayjs(detailModal.approval.created_at).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
              <Descriptions.Item label="执行原因" span={2}>
                {detailModal.approval.reason || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="类型" span={2}>
                <Tag>{detailModal.approval.task_type === 'command' ? '命令执行' : '脚本执行'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="命令/脚本" span={2}>
                <pre style={{
                  background: '#f5f5f5',
                  padding: 8,
                  borderRadius: 4,
                  margin: 0,
                  fontSize: 12,
                  maxHeight: 150,
                  overflow: 'auto',
                }}>
                  {detailModal.approval.task_type === 'command'
                    ? detailModal.approval.command
                    : `${detailModal.approval.interpreter} ${detailModal.approval.script_name}\n---\n${detailModal.approval.script_content?.slice(0, 500)}`}
                </pre>
              </Descriptions.Item>
              <Descriptions.Item label="风险等级">
                <Tag color={riskColorMap[detailModal.approval.risk_assessment.level]}>
                  {riskLabelMap[detailModal.approval.risk_assessment.level]}
                  ({detailModal.approval.risk_assessment.score}分)
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="影响服务器">
                {detailModal.approval.server_names.length} 台
                ({detailModal.approval.server_names.join(', ')})
              </Descriptions.Item>
            </Descriptions>

            <div>
              <div style={{ fontWeight: 'bold', marginBottom: 8 }}>审批流程 ({detailModal.approval.approval_type === 'serial' ? '串行审批' : '并行审批'})：</div>
              <List
                size="small"
                bordered
                dataSource={detailModal.approval.approval_steps}
                renderItem={(step, idx) => (
                  <List.Item>
                    <Space style={{ width: '100%' }}>
                      <Tag color="blue">第{idx + 1}步</Tag>
                      <Tag>{roleLabelMap[step.role]}</Tag>
                      <Tag color={statusColorMap[step.status]}>{statusLabelMap[step.status]}</Tag>
                      {step.approver && <span>审批人: {step.approver}</span>}
                      {step.approved_at && (
                        <span style={{ color: '#888' }}>
                          {dayjs(step.approved_at).format('YYYY-MM-DD HH:mm:ss')}
                        </span>
                      )}
                      {step.comment && <span style={{ color: '#666' }}>备注: {step.comment}</span>}
                    </Space>
                  </List.Item>
                )}
              />
            </div>

            <div>
              <div style={{ fontWeight: 'bold', marginBottom: 8 }}>风险评估详情：</div>
              <pre style={{
                background: '#f5f5f5',
                padding: 8,
                borderRadius: 4,
                margin: 0,
                fontSize: 12,
                whiteSpace: 'pre-wrap',
              }}>
                {detailModal.approval.risk_assessment.impact_description}
              </pre>
            </div>
          </Space>
        )}
      </Modal>

      <Modal
        title={actionModal.action === 'approved' ? '通过审批' : '拒绝审批'}
        open={actionModal.open}
        onCancel={() => setActionModal({ open: false, approval: null, action: 'approved' })}
        onOk={() => form.submit()}
        okText="确认"
        okButtonProps={actionModal.action === 'rejected' ? { danger: true } : { type: 'primary' }}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="comment"
            label={actionModal.action === 'approved' ? '审批意见（可选）' : '拒绝原因（必填）'}
            rules={actionModal.action === 'rejected' ? [{ required: true, message: '请填写拒绝原因' }] : []}
          >
            <TextArea rows={4} placeholder={actionModal.action === 'approved' ? '请输入审批意见...' : '请详细说明拒绝原因...'} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default ApprovalCenter;
