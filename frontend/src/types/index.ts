export interface ServerConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  private_key: string;
  tags: string[];
}

export interface ExecutionResult {
  task_id: string;
  server_id: string;
  server_name: string;
  command: string;
  exit_code: number | null;
  stdout: string;
  stderr: string;
  start_time: string;
  end_time: string | null;
  status: 'pending' | 'running' | 'success' | 'failed' | 'error' | 'aborted';
}

export interface StreamMessage {
  type: 'output' | 'status';
  task_id: string;
  server_id: string;
  server_name: string;
  stream: 'stdout' | 'stderr' | '';
  content: string;
  exit_code: number | null;
  status: string;
  timestamp: string;
}

export interface ScriptTemplate {
  id: string;
  name: string;
  description: string;
  script_content: string;
  interpreter: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface LogEntry {
  task_id: string;
  server_name: string;
  server_id: string;
  command: string;
  script_name: string | null;
  start_time: string;
  end_time: string;
  status: string;
  exit_code: number | null;
  output: string;
  log_file: string;
}

export interface CommandExecuteRequest {
  server_ids: string[];
  command: string;
  timeout?: number;
  env?: Record<string, string>;
  requester?: string;
  reason?: string;
}

export interface ScriptExecuteRequest {
  server_ids: string[];
  script_content: string;
  script_name?: string;
  interpreter?: string;
  args?: string[];
  timeout?: number;
  requester?: string;
  reason?: string;
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface RiskFactor {
  keyword: string;
  category: string;
  weight: number;
  description: string;
}

export interface RiskAssessment {
  score: number;
  level: RiskLevel;
  matched_keywords: RiskFactor[];
  requires_approval: boolean;
  approval_level: string;
  impact_description: string;
  affected_servers: number;
  affected_server_names: string[];
  execution_time_estimate: string;
  data_loss_risk: boolean;
  system_modification_risk: boolean;
  privilege_escalation_risk: boolean;
  network_access_risk: boolean;
}

export type ApprovalType = 'serial' | 'parallel';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'escalated' | 'expired' | 'cancelled';

export type ApproverRole = 'supervisor' | 'security_officer' | 'admin';

export interface ApprovalStep {
  id: string;
  role: ApproverRole;
  approver: string | null;
  status: ApprovalStatus;
  comment: string | null;
  approved_at: string | null;
  sla_deadline: string | null;
  order: number;
}

export interface ApprovalRequest {
  id: string;
  task_type: string;
  command: string;
  script_name: string | null;
  script_content: string | null;
  interpreter: string | null;
  args: string[];
  server_ids: string[];
  server_names: string[];
  timeout: number;
  env: Record<string, string>;
  requester: string;
  reason: string;
  risk_assessment: RiskAssessment;
  approval_type: ApprovalType;
  approval_steps: ApprovalStep[];
  current_step_index: number;
  status: ApprovalStatus;
  created_at: string;
  sla_expires_at: string | null;
  task_ids: string[];
  executed_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
}

export interface ApprovalActionRequest {
  approval_id: string;
  approver: string;
  role: ApproverRole;
  action: ApprovalStatus;
  comment?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  requester: string;
  requester_role: string;
  action: string;
  target_type: string;
  target_id: string;
  command_preview: string;
  server_ids: string[];
  server_names: string[];
  risk_level: RiskLevel;
  risk_score: number;
  approval_id: string | null;
  approval_status: string | null;
  task_ids: string[];
  execution_status: string | null;
  exit_code: number | null;
  output_preview: string;
  affected_resources: string[];
  ip_address: string | null;
  user_agent: string | null;
  details: Record<string, any>;
}

export interface AuditLogQuery {
  requester?: string;
  action?: string;
  risk_level?: RiskLevel;
  start_time?: string;
  end_time?: string;
  server_id?: string;
  approval_status?: string;
  keyword?: string;
  page: number;
  page_size: number;
}

export interface AuditLogQueryResult {
  total: number;
  page: number;
  page_size: number;
  results: AuditLogEntry[];
}

export interface ApprovalStats {
  total_requests: number;
  pending: number;
  approved: number;
  rejected: number;
  expired: number;
  cancelled: number;
  avg_approval_time_seconds: number;
  sla_breached_count: number;
  sla_breach_rate: number;
  by_risk_level: Record<string, number>;
  by_role: Record<string, number>;
  by_approver: Record<string, number>;
  daily_stats: Array<Record<string, any>>;
}

export interface SLAStats {
  total_approvals: number;
  on_time: number;
  breached: number;
  breach_rate: number;
  avg_response_time_seconds: number;
  p50_response_time_seconds: number;
  p95_response_time_seconds: number;
  p99_response_time_seconds: number;
  by_role: Record<string, Record<string, any>>;
}

export interface RunningTaskMonitor {
  task_id: string;
  server_id: string;
  server_name: string;
  command: string;
  status: string;
  start_time: string;
  duration_seconds: number;
  requester: string;
  approval_id: string | null;
  can_abort: boolean;
}

export interface AbortTaskRequest {
  task_id: string;
  aborter: string;
  reason?: string;
}
