import React, { useState, useEffect, useCallback } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  Modal,
  Input,
  Card,
  Row,
  Col,
  Statistic,
  message,
  Badge,
  Tooltip,
} from 'antd';
import {
  StopOutlined,
  ReloadOutlined,
  PlayCircleOutlined,
  ClockCircleOutlined,
  PauseCircleOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { approvalApi } from '../../services/api';
import type { RunningTaskMonitor } from '../../types';

interface AbortModalState {
  open: boolean;
  task: RunningTaskMonitor | null;
  reason: string;
  aborter: string;
}

const TaskMonitor: React.FC = () => {
  const [tasks, setTasks] = useState<RunningTaskMonitor[]>([]);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [abortModal, setAbortModal] = useState<AbortModalState>({
    open: false,
    task: null,
    reason: '',
    aborter: localStorage.getItem('currentUser') || 'admin',
  });

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await approvalApi.listRunningTasks();
      setTasks(data);
    } catch (e: any) {
      message.error('加载任务列表失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
    if (!autoRefresh) return;
    const timer = setInterval(loadTasks, 5000);
    return () => clearInterval(timer);
  }, [loadTasks, autoRefresh]);

  const handleAbort = async () => {
    if (!abortModal.task) return;
    try {
      await approvalApi.abortTask({
        task_id: abortModal.task.task_id,
        aborter: abortModal.aborter,
        reason: abortModal.reason,
      });
      message.success('已发送中止请求');
      setAbortModal({ open: false, task: null, reason: '', aborter: abortModal.aborter });
      loadTasks();
    } catch (e: any) {
      message.error(e.response?.data?.detail || '中止失败');
    }
  };

  const formatDuration = (seconds: number) => {
    if (seconds < 60) return `${Math.round(seconds)}秒`;
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    if (m < 60) return `${m}分${s}秒`;
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return `${h}时${mm}分${s}秒`;
  };

  const columns = [
    {
      title: '任务ID',
      dataIndex: 'task_id',
      key: 'task_id',
      width: 200,
      render: (v: string) => <code style={{ fontSize: 12 }}>{v}</code>,
    },
    {
      title: '服务器',
      key: 'server',
      width: 180,
      render: (_: any, record: RunningTaskMonitor) => (
        <Space direction="vertical" size={0}>
          <span>{record.server_name}</span>
          <span style={{ color: '#888', fontSize: 12 }}>{record.server_id}</span>
        </Space>
      ),
    },
    {
      title: '命令',
      dataIndex: 'command',
      key: 'command',
      ellipsis: true,
      render: (v: string) => (
        <Tooltip title={v}>
          <code style={{ fontSize: 12 }}>{v}</code>
        </Tooltip>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (v: string) => {
        const colorMap: Record<string, 'success' | 'error' | 'default' | 'warning' | 'processing'> = {
          running: 'processing',
          pending: 'warning',
          aborted: 'default',
          success: 'success',
          failed: 'error',
          error: 'error',
        };
        const textMap: Record<string, string> = {
          running: '执行中',
          pending: '等待中',
          aborted: '已中止',
          success: '成功',
          failed: '失败',
          error: '错误',
        };
        return <Badge status={colorMap[v] || 'default'} text={textMap[v] || v} />;
      },
    },
    {
      title: '开始时间',
      dataIndex: 'start_time',
      key: 'start_time',
      width: 170,
      render: (v: string) => dayjs(v).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      title: '已执行时长',
      dataIndex: 'duration_seconds',
      key: 'duration',
      width: 120,
      render: (v: number) => (
        <Space>
          <ClockCircleOutlined />
          <span>{formatDuration(v)}</span>
        </Space>
      ),
      sorter: (a: RunningTaskMonitor, b: RunningTaskMonitor) => a.duration_seconds - b.duration_seconds,
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      fixed: 'right' as const,
      render: (_: any, record: RunningTaskMonitor) => (
        <Button
          type="primary"
          danger
          size="small"
          icon={<StopOutlined />}
          disabled={!record.can_abort}
          onClick={() => setAbortModal({
            open: true,
            task: record,
            reason: '',
            aborter: localStorage.getItem('currentUser') || 'admin',
          })}
        >
          紧急中止
        </Button>
      ),
    },
  ];

  const runningCount = tasks.filter(t => t.status === 'running').length;
  const pendingCount = tasks.filter(t => t.status === 'pending').length;

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Row gutter={16}>
        <Col span={8}>
          <Card>
            <Statistic
              title="执行中任务"
              value={runningCount}
              valueStyle={{ color: '#1890ff' }}
              prefix={<PlayCircleOutlined spin={runningCount > 0} />}
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic
              title="等待中任务"
              value={pendingCount}
              valueStyle={{ color: '#faad14' }}
              prefix={<PauseCircleOutlined />}
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic
              title="活动任务总数"
              value={tasks.length}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title="实时任务监控"
        extra={
          <Space>
            <Button
              type={autoRefresh ? 'primary' : 'default'}
              onClick={() => setAutoRefresh(!autoRefresh)}
              icon={autoRefresh ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
            >
              {autoRefresh ? '自动刷新中' : '已暂停'}
            </Button>
            <Button icon={<ReloadOutlined />} onClick={loadTasks}>
              刷新
            </Button>
          </Space>
        }
      >
        <Table
          rowKey="task_id"
          columns={columns}
          dataSource={tasks}
          loading={loading}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 1200 }}
          locale={{ emptyText: '暂无运行中的任务' }}
        />
      </Card>

      <Modal
        title="确认紧急中止任务"
        open={abortModal.open}
        onCancel={() => setAbortModal({ open: false, task: null, reason: '', aborter: abortModal.aborter })}
        onOk={handleAbort}
        okText="确认中止"
        okButtonProps={{ danger: true }}
      >
        {abortModal.task && (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <div style={{ background: '#fff2e8', padding: 12, borderRadius: 4, border: '1px solid #ffd591' }}>
              <div style={{ fontWeight: 'bold', color: '#d46b08', marginBottom: 8 }}>
                ⚠️ 中止警告
              </div>
              <div style={{ color: '#873800', fontSize: 13 }}>
                紧急中止会强制终止SSH连接，正在执行的命令可能会留下不完整的状态，
                请谨慎使用！
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 'bold', marginBottom: 4 }}>任务信息：</div>
              <div style={{ padding: 8, background: '#f5f5f5', borderRadius: 4, fontFamily: 'monospace', fontSize: 12 }}>
                任务ID: {abortModal.task.task_id}<br />
                服务器: {abortModal.task.server_name} ({abortModal.task.server_id})<br />
                命令: {abortModal.task.command.slice(0, 100)}<br />
                已执行: {formatDuration(abortModal.task.duration_seconds)}
              </div>
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>操作人:</div>
              <Input
                value={abortModal.aborter}
                onChange={e => setAbortModal({ ...abortModal, aborter: e.target.value })}
              />
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>中止原因:</div>
              <Input.TextArea
                rows={3}
                value={abortModal.reason}
                onChange={e => setAbortModal({ ...abortModal, reason: e.target.value })}
                placeholder="请输入中止原因（可选）"
              />
            </div>
          </Space>
        )}
      </Modal>
    </Space>
  );
};

export default TaskMonitor;
