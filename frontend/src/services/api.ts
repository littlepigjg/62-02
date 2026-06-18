import axios from 'axios';
import type {
  ServerConfig,
  ExecutionResult,
  ScriptTemplate,
  LogEntry,
  CommandExecuteRequest,
  ScriptExecuteRequest,
  RiskAssessment,
  ApprovalRequest,
  ApprovalActionRequest,
  ApprovalStatus,
  ApproverRole,
  AuditLogQuery,
  AuditLogQueryResult,
  ApprovalStats,
  SLAStats,
  RunningTaskMonitor,
  AbortTaskRequest,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

export const serversApi = {
  list: (tag?: string): Promise<ServerConfig[]> =>
    api.get('/servers', { params: { tag } }).then(r => r.data),
  get: (id: string): Promise<ServerConfig> =>
    api.get(`/servers/${id}`).then(r => r.data),
  tags: (): Promise<string[]> =>
    api.get('/servers/tags').then(r => r.data),
  create: (data: Partial<ServerConfig>): Promise<ServerConfig> =>
    api.post('/servers', data).then(r => r.data),
  update: (id: string, data: Partial<ServerConfig>): Promise<ServerConfig> =>
    api.put(`/servers/${id}`, data).then(r => r.data),
  delete: (id: string): Promise<void> =>
    api.delete(`/servers/${id}`).then(r => r.data),
  test: (id: string): Promise<{ success: boolean; message: string }> =>
    api.post(`/servers/${id}/test`).then(r => r.data),
};

export const executeApi = {
  command: (data: CommandExecuteRequest): Promise<ExecutionResult[]> =>
    api.post('/execute/command', data).then(r => r.data),
  script: (data: ScriptExecuteRequest): Promise<ExecutionResult[]> =>
    api.post('/execute/script', data).then(r => r.data),
  listTasks: (serverId?: string, limit = 100): Promise<ExecutionResult[]> =>
    api.get('/execute/tasks', { params: { server_id: serverId, limit } }).then(r => r.data),
  getTask: (taskId: string): Promise<ExecutionResult> =>
    api.get(`/execute/tasks/${taskId}`).then(r => r.data),
};

export const templatesApi = {
  list: (tag?: string, keyword?: string): Promise<ScriptTemplate[]> =>
    api.get('/templates', { params: { tag, keyword } }).then(r => r.data),
  tags: (): Promise<string[]> =>
    api.get('/templates/tags').then(r => r.data),
  get: (id: string): Promise<ScriptTemplate> =>
    api.get(`/templates/${id}`).then(r => r.data),
  create: (data: Partial<ScriptTemplate> & { name: string; script_content: string }): Promise<ScriptTemplate> =>
    api.post('/templates', data).then(r => r.data),
  update: (id: string, data: Partial<ScriptTemplate>): Promise<ScriptTemplate> =>
    api.put(`/templates/${id}`, data).then(r => r.data),
  delete: (id: string): Promise<void> =>
    api.delete(`/templates/${id}`).then(r => r.data),
};

export const logsApi = {
  list: (params: { date?: string; server_id?: string; limit?: number } = {}): Promise<LogEntry[]> =>
    api.get('/logs', { params }).then(r => r.data),
  dates: (): Promise<string[]> =>
    api.get('/logs/dates').then(r => r.data),
  getByTask: (taskId: string): Promise<LogEntry> =>
    api.get(`/logs/${taskId}`).then(r => r.data),
};

export const approvalApi = {
  assessCommand: (data: CommandExecuteRequest): Promise<RiskAssessment> =>
    api.post('/approval/assess/command', data).then(r => r.data),
  assessScript: (data: ScriptExecuteRequest): Promise<RiskAssessment> =>
    api.post('/approval/assess/script', data).then(r => r.data),
  createCommandApproval: (data: CommandExecuteRequest): Promise<ApprovalRequest> =>
    api.post('/approval/create/command', data).then(r => r.data),
  createScriptApproval: (data: ScriptExecuteRequest): Promise<ApprovalRequest> =>
    api.post('/approval/create/script', data).then(r => r.data),
  action: (data: ApprovalActionRequest): Promise<ApprovalRequest> =>
    api.post('/approval/action', data).then(r => r.data),
  cancel: (approvalId: string, cancelledBy: string, reason = ''): Promise<ApprovalRequest> =>
    api.post(`/approval/cancel/${approvalId}`, null, { params: { cancelled_by: cancelledBy, reason } }).then(r => r.data),
  list: (params?: {
    status?: ApprovalStatus;
    requester?: string;
    role?: ApproverRole;
    approver?: string;
    limit?: number;
  }): Promise<ApprovalRequest[]> =>
    api.get('/approval/list', { params }).then(r => r.data),
  get: (approvalId: string): Promise<ApprovalRequest> =>
    api.get(`/approval/${approvalId}`).then(r => r.data),
  pendingCount: (role?: ApproverRole): Promise<{ count: number }> =>
    api.get('/approval/pending/count', { params: { role } }).then(r => r.data),
  queryAudit: (data: AuditLogQuery): Promise<AuditLogQueryResult> =>
    api.post('/approval/audit/query', data).then(r => r.data),
  exportAudit: (data: AuditLogQuery): Promise<string> =>
    api.post('/approval/audit/export', data, { responseType: 'blob' }).then(r => r.data),
  getStats: (days = 30): Promise<ApprovalStats> =>
    api.get('/approval/stats/approval', { params: { days } }).then(r => r.data),
  getSLAStats: (days = 30): Promise<SLAStats> =>
    api.get('/approval/stats/sla', { params: { days } }).then(r => r.data),
  listRunningTasks: (): Promise<RunningTaskMonitor[]> =>
    api.get('/approval/tasks/running').then(r => r.data),
  abortTask: (data: AbortTaskRequest): Promise<{ success: boolean; task_id: string }> =>
    api.post('/approval/tasks/abort', data).then(r => r.data),
};

export default api;
