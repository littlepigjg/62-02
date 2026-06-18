from typing import List, Optional, Dict, Any
from datetime import datetime
from enum import Enum
from pydantic import BaseModel, Field


class CommandExecuteRequest(BaseModel):
    server_ids: List[str]
    command: str
    timeout: int = 300
    env: Dict[str, str] = Field(default_factory=dict)
    requester: str = "anonymous"
    reason: Optional[str] = ""


class ScriptExecuteRequest(BaseModel):
    server_ids: List[str]
    script_content: str
    script_name: Optional[str] = "script.sh"
    interpreter: str = "bash"
    args: List[str] = Field(default_factory=list)
    timeout: int = 300
    requester: str = "anonymous"
    reason: Optional[str] = ""


class TemplateCreateRequest(BaseModel):
    name: str
    description: Optional[str] = ""
    script_content: str
    interpreter: str = "bash"
    tags: List[str] = Field(default_factory=list)


class TemplateUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    script_content: Optional[str] = None
    interpreter: Optional[str] = None
    tags: Optional[List[str]] = None


class ExecutionOutput(BaseModel):
    server_id: str
    server_name: str
    task_id: str
    stream: str
    content: str
    timestamp: str = Field(default_factory=lambda: datetime.now().isoformat())


class ExecutionResult(BaseModel):
    task_id: str
    server_id: str
    server_name: str
    command: str
    exit_code: Optional[int] = None
    stdout: str = ""
    stderr: str = ""
    start_time: str
    end_time: Optional[str] = None
    status: str = "running"


class LogEntry(BaseModel):
    task_id: str
    server_id: str
    server_name: str
    command: str
    script_name: Optional[str] = None
    exit_code: Optional[int] = None
    start_time: str
    end_time: Optional[str] = None
    status: str
    output: str = ""


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class RiskFactor(BaseModel):
    keyword: str
    category: str
    weight: int
    description: str


class RiskAssessment(BaseModel):
    score: int = 0
    level: RiskLevel = RiskLevel.LOW
    matched_keywords: List[RiskFactor] = Field(default_factory=list)
    requires_approval: bool = False
    approval_level: str = "none"
    impact_description: str = ""
    affected_servers: int = 0
    affected_server_names: List[str] = Field(default_factory=list)
    execution_time_estimate: str = ""
    data_loss_risk: bool = False
    system_modification_risk: bool = False
    privilege_escalation_risk: bool = False
    network_access_risk: bool = False


class ApprovalType(str, Enum):
    SERIAL = "serial"
    PARALLEL = "parallel"


class ApprovalStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    ESCALATED = "escalated"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class ApproverRole(str, Enum):
    SUPERVISOR = "supervisor"
    SECURITY_OFFICER = "security_officer"
    ADMIN = "admin"


class ApprovalStep(BaseModel):
    id: str
    role: ApproverRole
    approver: Optional[str] = None
    status: ApprovalStatus = ApprovalStatus.PENDING
    comment: Optional[str] = ""
    approved_at: Optional[str] = None
    sla_deadline: Optional[str] = None
    order: int = 0


class ApprovalRequest(BaseModel):
    id: str
    task_type: str
    command: str
    script_name: Optional[str] = None
    script_content: Optional[str] = None
    interpreter: Optional[str] = None
    args: List[str] = Field(default_factory=list)
    server_ids: List[str]
    server_names: List[str] = Field(default_factory=list)
    timeout: int = 300
    env: Dict[str, str] = Field(default_factory=dict)
    requester: str
    reason: str = ""
    risk_assessment: RiskAssessment
    approval_type: ApprovalType = ApprovalType.SERIAL
    approval_steps: List[ApprovalStep] = Field(default_factory=list)
    current_step_index: int = 0
    status: ApprovalStatus = ApprovalStatus.PENDING
    created_at: str
    sla_expires_at: Optional[str] = None
    task_ids: List[str] = Field(default_factory=list)
    executed_at: Optional[str] = None
    cancelled_at: Optional[str] = None
    cancelled_by: Optional[str] = None


class ApprovalActionRequest(BaseModel):
    approval_id: str
    approver: str
    role: ApproverRole
    action: ApprovalStatus
    comment: Optional[str] = ""


class AuditLogEntry(BaseModel):
    id: str
    timestamp: str
    requester: str
    requester_role: str = "user"
    action: str
    target_type: str
    target_id: str
    command_preview: str
    server_ids: List[str] = Field(default_factory=list)
    server_names: List[str] = Field(default_factory=list)
    risk_level: RiskLevel = RiskLevel.LOW
    risk_score: int = 0
    approval_id: Optional[str] = None
    approval_status: Optional[str] = None
    task_ids: List[str] = Field(default_factory=list)
    execution_status: Optional[str] = None
    exit_code: Optional[int] = None
    output_preview: str = ""
    affected_resources: List[str] = Field(default_factory=list)
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    details: Dict[str, Any] = Field(default_factory=dict)


class AuditLogQuery(BaseModel):
    requester: Optional[str] = None
    action: Optional[str] = None
    risk_level: Optional[RiskLevel] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    server_id: Optional[str] = None
    approval_status: Optional[str] = None
    keyword: Optional[str] = None
    page: int = 1
    page_size: int = 50


class AuditLogQueryResult(BaseModel):
    total: int
    page: int
    page_size: int
    results: List[AuditLogEntry]


class ApprovalStats(BaseModel):
    total_requests: int = 0
    pending: int = 0
    approved: int = 0
    rejected: int = 0
    expired: int = 0
    cancelled: int = 0
    avg_approval_time_seconds: float = 0.0
    sla_breached_count: int = 0
    sla_breach_rate: float = 0.0
    by_risk_level: Dict[str, int] = Field(default_factory=dict)
    by_role: Dict[str, int] = Field(default_factory=dict)
    by_approver: Dict[str, int] = Field(default_factory=dict)
    daily_stats: List[Dict[str, Any]] = Field(default_factory=list)


class SLAStats(BaseModel):
    total_approvals: int = 0
    on_time: int = 0
    breached: int = 0
    breach_rate: float = 0.0
    avg_response_time_seconds: float = 0.0
    p50_response_time_seconds: float = 0.0
    p95_response_time_seconds: float = 0.0
    p99_response_time_seconds: float = 0.0
    by_role: Dict[str, Dict[str, Any]] = Field(default_factory=dict)


class RunningTaskMonitor(BaseModel):
    task_id: str
    server_id: str
    server_name: str
    command: str
    status: str
    start_time: str
    duration_seconds: float = 0.0
    requester: str = ""
    approval_id: Optional[str] = None
    can_abort: bool = True


class AbortTaskRequest(BaseModel):
    task_id: str
    aborter: str
    reason: Optional[str] = ""
