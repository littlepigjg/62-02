import React, { useEffect, useState } from 'react';
import { Layout, Tabs, Badge } from 'antd';
import {
  DesktopOutlined,
  CodeOutlined,
  FileTextOutlined,
  HistoryOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
  AuditOutlined,
  EyeOutlined,
} from '@ant-design/icons';
import MachineManagement from './components/MachineManagement';
import TerminalPanel from './components/TerminalPanel';
import ScriptLibrary from './components/ScriptLibrary';
import LogViewer from './components/LogViewer';
import ApprovalCenter from './components/ApprovalCenter';
import TaskMonitor from './components/TaskMonitor';
import AuditDashboard from './components/AuditDashboard';
import { useAppStore } from './store';
import { wsService } from './services/websocket';
import { approvalApi } from './services/api';

const { Header, Content } = Layout;

const App: React.FC = () => {
  const { currentTab, setCurrentTab, handleStreamMessage, activeTasks } = useAppStore();
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);

  useEffect(() => {
    const unsub = wsService.onMessage(handleStreamMessage);
    return () => unsub();
  }, [handleStreamMessage]);

  useEffect(() => {
    const loadCount = () => {
      approvalApi.pendingCount().then(r => setPendingApprovalCount(r.count)).catch(() => {});
    };
    loadCount();
    const timer = setInterval(loadCount, 30000);
    return () => clearInterval(timer);
  }, []);

  const runningCount = Array.from(activeTasks.values()).filter(
    t => t.status === 'running' || t.status === 'pending'
  ).length;

  const tabItems = [
    {
      key: 'execute',
      label: (
        <span>
          <DesktopOutlined />
          命令执行
          {runningCount > 0 && <Badge count={runningCount} style={{ marginLeft: 8 }} />}
        </span>
      ),
      children: <TerminalPanel />,
    },
    {
      key: 'approvals',
      label: (
        <span>
          <SafetyCertificateOutlined />
          审批中心
          {pendingApprovalCount > 0 && (
            <Badge count={pendingApprovalCount} style={{ marginLeft: 8 }} />
          )}
        </span>
      ),
      children: <ApprovalCenter />,
    },
    {
      key: 'monitor',
      label: (
        <span>
          <EyeOutlined />
          实时监控
          {runningCount > 0 && <Badge dot style={{ marginLeft: 8 }} />}
        </span>
      ),
      children: <TaskMonitor />,
    },
    {
      key: 'audit',
      label: (
        <span>
          <AuditOutlined />
          审计报表
        </span>
      ),
      children: <AuditDashboard />,
    },
    {
      key: 'machines',
      label: (
        <span>
          <CodeOutlined />
          机器管理
        </span>
      ),
      children: <MachineManagement />,
    },
    {
      key: 'templates',
      label: (
        <span>
          <FileTextOutlined />
          脚本库
        </span>
      ),
      children: <ScriptLibrary />,
    },
    {
      key: 'logs',
      label: (
        <span>
          <HistoryOutlined />
          执行历史
        </span>
      ),
      children: <LogViewer />,
    },
  ];

  return (
    <Layout className="app-layout">
      <Header className="app-header">
        <h1>🚀 远程命令执行与脚本管理平台 <span style={{ fontSize: 14, fontWeight: 'normal', marginLeft: 12 }}>v2.0 - 安全合规版</span></h1>
      </Header>
      <Content className="app-content">
        <Tabs
          activeKey={currentTab}
          onChange={setCurrentTab}
          items={tabItems}
          size="large"
        />
      </Content>
    </Layout>
  );
};

export default App;
