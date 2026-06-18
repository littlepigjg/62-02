import React from 'react';
import { Modal, Tag, Progress, Descriptions, Alert, Space, List } from 'antd';
import {
  WarningOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { RiskAssessment, RiskLevel } from '../../types';

interface RiskConfirmModalProps {
  open: boolean;
  riskAssessment: RiskAssessment | null;
  requester: string;
  reason: string;
  onRequesterChange: (v: string) => void;
  onReasonChange: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLoading?: boolean;
}

const levelColorMap: Record<RiskLevel, string> = {
  low: 'green',
  medium: 'gold',
  high: 'orange',
  critical: 'red',
};

const levelLabelMap: Record<RiskLevel, string> = {
  low: '低风险',
  medium: '中等风险',
  high: '高风险',
  critical: '极高风险',
};

const levelIconMap: Record<RiskLevel, React.ReactNode> = {
  low: <CheckCircleOutlined />,
  medium: <ExclamationCircleOutlined />,
  high: <WarningOutlined />,
  critical: <ThunderboltOutlined />,
};

const categoryLabelMap: Record<string, string> = {
  data_loss: '数据丢失',
  system_modification: '系统修改',
  privilege_escalation: '权限提升',
  network_access: '网络访问',
  code_execution: '代码执行',
};

const RiskConfirmModal: React.FC<RiskConfirmModalProps> = ({
  open,
  riskAssessment,
  requester,
  reason,
  onRequesterChange,
  onReasonChange,
  onConfirm,
  onCancel,
  confirmLoading,
}) => {
  if (!riskAssessment) return null;

  const scorePercent = Math.min(100, riskAssessment.score);
  const requiresApproval = riskAssessment.requires_approval;
  const isCritical = riskAssessment.level === 'critical' || riskAssessment.level === 'high';

  return (
    <Modal
      title={
        <Space>
          {levelIconMap[riskAssessment.level]}
          <span>命令风险评估报告</span>
          <Tag color={levelColorMap[riskAssessment.level]}>
            {levelLabelMap[riskAssessment.level]}
          </Tag>
        </Space>
      }
      open={open}
      onOk={onConfirm}
      onCancel={onCancel}
      confirmLoading={confirmLoading}
      okText={requiresApproval ? '提交审批' : '确认执行'}
      okButtonProps={{ danger: isCritical }}
      cancelText="取消"
      width={680}
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        {isCritical && (
          <Alert
            type="error"
            showIcon
            message="高危操作警告"
            description="此操作可能导致数据丢失或系统损坏，请务必仔细确认！"
          />
        )}

        <Descriptions column={1} bordered size="small">
          <Descriptions.Item label="风险评分">
            <Progress
              percent={scorePercent}
              status={isCritical ? 'exception' : riskAssessment.level === 'medium' ? 'active' : 'normal'}
              strokeColor={levelColorMap[riskAssessment.level]}
              showInfo
              format={percent => `${riskAssessment.score} 分`}
            />
          </Descriptions.Item>
          <Descriptions.Item label="预计执行时间">
            {riskAssessment.execution_time_estimate}
          </Descriptions.Item>
          <Descriptions.Item label="影响服务器">
            {riskAssessment.affected_servers} 台
            <Tag style={{ marginLeft: 8 }}>
              {riskAssessment.affected_server_names.slice(0, 3).join(', ')}
              {riskAssessment.affected_server_names.length > 3 &&
                ` 等${riskAssessment.affected_server_names.length}台`}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="是否需要审批">
            {requiresApproval ? (
              <Tag color="red">需要审批</Tag>
            ) : (
              <Tag color="green">无需审批，可直接执行</Tag>
            )}
          </Descriptions.Item>
        </Descriptions>

        <Space direction="vertical" size="small">
          <div style={{ fontWeight: 'bold' }}>风险类型标记：</div>
          <Space wrap>
            <Tag icon={riskAssessment.data_loss_risk ? <WarningOutlined /> : <CheckCircleOutlined />}
              color={riskAssessment.data_loss_risk ? 'red' : 'green'}>
              数据丢失风险
            </Tag>
            <Tag icon={riskAssessment.system_modification_risk ? <WarningOutlined /> : <CheckCircleOutlined />}
              color={riskAssessment.system_modification_risk ? 'orange' : 'green'}>
              系统修改风险
            </Tag>
            <Tag icon={riskAssessment.privilege_escalation_risk ? <WarningOutlined /> : <CheckCircleOutlined />}
              color={riskAssessment.privilege_escalation_risk ? 'gold' : 'green'}>
              权限提升风险
            </Tag>
            <Tag icon={riskAssessment.network_access_risk ? <WarningOutlined /> : <CheckCircleOutlined />}
              color={riskAssessment.network_access_risk ? 'blue' : 'green'}>
              网络访问风险
            </Tag>
          </Space>
        </Space>

        {riskAssessment.matched_keywords.length > 0 && (
          <Space direction="vertical" size="small">
            <div style={{ fontWeight: 'bold' }}>检测到的敏感操作 ({riskAssessment.matched_keywords.length}项)：</div>
            <List
              size="small"
              bordered
              dataSource={riskAssessment.matched_keywords}
              renderItem={item => (
                <List.Item>
                  <Space>
                    <Tag color="red">{categoryLabelMap[item.category] || item.category}</Tag>
                    <span style={{ fontFamily: 'monospace', color: '#c00' }}>{item.keyword}</span>
                    <span style={{ color: '#666' }}>- {item.description}</span>
                    <Tag color="orange">权重: {item.weight}</Tag>
                  </Space>
                </List.Item>
              )}
            />
          </Space>
        )}

        <Alert
          type="info"
          showIcon
          message="影响评估"
          description={
            <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 12 }}>
              {riskAssessment.impact_description}
            </pre>
          }
        />
      </Space>
    </Modal>
  );
};

export default RiskConfirmModal;
