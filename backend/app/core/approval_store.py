import json
import threading
import uuid
import os
import csv
import io
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional, Dict, Any, Tuple

from ..config import BASE_DIR
from ..models import (
    ApprovalRequest,
    ApprovalStatus,
    AuditLogEntry,
    AuditLogQuery,
    AuditLogQueryResult,
    ApprovalStats,
    SLAStats,
    RiskLevel,
    ApproverRole,
)


APPROVALS_DIR = BASE_DIR / "approvals"
AUDIT_DIR = BASE_DIR / "audit_logs"
APPROVALS_DIR.mkdir(exist_ok=True)
AUDIT_DIR.mkdir(exist_ok=True)


def _now_iso() -> str:
    return datetime.now().isoformat()


def _parse_iso(s: str) -> datetime:
    try:
        return datetime.fromisoformat(s)
    except Exception:
        return datetime.now()


class ApprovalStore:
    def __init__(self):
        self._lock = threading.RLock()
        self._approvals: Dict[str, ApprovalRequest] = {}
        self._file = APPROVALS_DIR / "approvals.json"
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            with open(self._file, "r", encoding="utf-8") as f:
                data = json.load(f)
            for item in data:
                try:
                    req = ApprovalRequest(**item)
                    self._approvals[req.id] = req
                except Exception:
                    pass
        except Exception:
            pass

    def _persist(self) -> None:
        try:
            data = [req.model_dump() for req in self._approvals.values()]
            tmp = self._file.with_suffix(".tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            tmp.replace(self._file)
        except Exception:
            pass

    def save(self, approval: ApprovalRequest) -> None:
        with self._lock:
            self._approvals[approval.id] = approval
            self._persist()

    def get(self, approval_id: str) -> Optional[ApprovalRequest]:
        with self._lock:
            return self._approvals.get(approval_id)

    def list_all(self) -> List[ApprovalRequest]:
        with self._lock:
            return list(self._approvals.values())

    def list_pending(self, role: Optional[ApproverRole] = None, approver: Optional[str] = None) -> List[ApprovalRequest]:
        result = []
        with self._lock:
            for req in self._approvals.values():
                if req.status != ApprovalStatus.PENDING:
                    continue
                if role:
                    has_role = any(
                        s.role == role and s.status == ApprovalStatus.PENDING
                        for s in req.approval_steps
                    )
                    if not has_role:
                        continue
                if approver:
                    has_approver = any(
                        (s.approver == approver or s.approver is None) and s.status == ApprovalStatus.PENDING
                        for s in req.approval_steps
                    )
                    if not has_approver:
                        continue
                result.append(req)
        result.sort(key=lambda r: _parse_iso(r.created_at), reverse=True)
        return result

    def list_by_requester(self, requester: str) -> List[ApprovalRequest]:
        result = []
        with self._lock:
            for req in self._approvals.values():
                if req.requester == requester:
                    result.append(req)
        result.sort(key=lambda r: _parse_iso(r.created_at), reverse=True)
        return result

    def list_by_status(self, status: ApprovalStatus) -> List[ApprovalRequest]:
        result = []
        with self._lock:
            for req in self._approvals.values():
                if req.status == status:
                    result.append(req)
        result.sort(key=lambda r: _parse_iso(r.created_at), reverse=True)
        return result

    def delete(self, approval_id: str) -> bool:
        with self._lock:
            if approval_id in self._approvals:
                del self._approvals[approval_id]
                self._persist()
                return True
            return False


approval_store = ApprovalStore()


class AuditLogStore:
    def __init__(self):
        self._lock = threading.RLock()
        self._logs: List[AuditLogEntry] = []
        self._file = AUDIT_DIR / "audit_logs.json"
        self._load()

    def _load(self) -> None:
        if not self._file.exists():
            return
        try:
            with open(self._file, "r", encoding="utf-8") as f:
                data = json.load(f)
            for item in data:
                try:
                    entry = AuditLogEntry(**item)
                    self._logs.append(entry)
                except Exception:
                    pass
        except Exception:
            pass

    def _persist(self) -> None:
        try:
            data = [log.model_dump() for log in self._logs]
            tmp = self._file.with_suffix(".tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            tmp.replace(self._file)
        except Exception:
            pass

    def add(self, entry: AuditLogEntry) -> None:
        with self._lock:
            self._logs.append(entry)
            self._persist()

    def query(self, q: AuditLogQuery) -> AuditLogQueryResult:
        with self._lock:
            results = list(self._logs)

        if q.requester:
            results = [r for r in results if q.requester.lower() in r.requester.lower()]
        if q.action:
            results = [r for r in results if q.action.lower() in r.action.lower()]
        if q.risk_level:
            results = [r for r in results if r.risk_level == q.risk_level]
        if q.server_id:
            results = [r for r in results if q.server_id in r.server_ids]
        if q.approval_status:
            results = [r for r in results if r.approval_status and q.approval_status.lower() in r.approval_status.lower()]
        if q.keyword:
            kw = q.keyword.lower()
            results = [
                r for r in results
                if kw in r.command_preview.lower()
                or kw in r.output_preview.lower()
                or kw in (r.requester.lower())
            ]
        if q.start_time:
            start = _parse_iso(q.start_time)
            results = [r for r in results if _parse_iso(r.timestamp) >= start]
        if q.end_time:
            end = _parse_iso(q.end_time)
            results = [r for r in results if _parse_iso(r.timestamp) <= end]

        results.sort(key=lambda r: _parse_iso(r.timestamp), reverse=True)

        total = len(results)
        page = max(1, q.page)
        page_size = max(1, min(200, q.page_size))
        start_idx = (page - 1) * page_size
        end_idx = start_idx + page_size
        paged = results[start_idx:end_idx]

        return AuditLogQueryResult(
            total=total,
            page=page,
            page_size=page_size,
            results=paged,
        )

    def list_all(self, limit: int = 1000) -> List[AuditLogEntry]:
        with self._lock:
            logs = sorted(self._logs, key=lambda r: _parse_iso(r.timestamp), reverse=True)
            return logs[:limit]

    def export_csv(self, q: Optional[AuditLogQuery] = None) -> str:
        if q:
            query_result = self.query(q)
            logs = query_result.results
        else:
            logs = self.list_all(limit=10000)

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "时间", "申请人", "角色", "操作", "目标类型", "目标ID",
            "命令预览", "服务器ID", "服务器名称", "风险等级", "风险评分",
            "审批ID", "审批状态", "任务ID", "执行状态", "退出码",
            "输出预览", "影响资源", "IP地址", "User-Agent",
        ])
        for log in logs:
            writer.writerow([
                log.timestamp,
                log.requester,
                log.requester_role,
                log.action,
                log.target_type,
                log.target_id,
                log.command_preview[:200],
                ",".join(log.server_ids),
                ",".join(log.server_names),
                log.risk_level,
                log.risk_score,
                log.approval_id or "",
                log.approval_status or "",
                ",".join(log.task_ids),
                log.execution_status or "",
                log.exit_code if log.exit_code is not None else "",
                log.output_preview[:200],
                ",".join(log.affected_resources),
                log.ip_address or "",
                log.user_agent or "",
            ])
        return output.getvalue()

    def get_approval_stats(self, days: int = 30) -> ApprovalStats:
        with self._lock:
            logs = list(self._logs)
            approvals = approval_store.list_all()

        stats = ApprovalStats()
        stats.total_requests = len(approvals)

        now = datetime.now()
        cutoff = now - timedelta(days=days)

        recent = [a for a in approvals if _parse_iso(a.created_at) >= cutoff]
        daily: Dict[str, Dict[str, Any]] = {}

        for a in approvals:
            if a.status == ApprovalStatus.PENDING:
                stats.pending += 1
            elif a.status == ApprovalStatus.APPROVED:
                stats.approved += 1
            elif a.status == ApprovalStatus.REJECTED:
                stats.rejected += 1
            elif a.status == ApprovalStatus.EXPIRED:
                stats.expired += 1
            elif a.status == ApprovalStatus.CANCELLED:
                stats.cancelled += 1

            lvl = a.risk_assessment.level.value
            stats.by_risk_level[lvl] = stats.by_risk_level.get(lvl, 0) + 1

            for step in a.approval_steps:
                if step.approver and step.status == ApprovalStatus.APPROVED:
                    stats.by_approver[step.approver] = stats.by_approver.get(step.approver, 0) + 1
                role_key = step.role.value
                stats.by_role[role_key] = stats.by_role.get(role_key, 0) + 1

            if a.created_at:
                day = _parse_iso(a.created_at).strftime("%Y-%m-%d")
                if day not in daily:
                    daily[day] = {"date": day, "total": 0, "approved": 0, "rejected": 0}
                daily[day]["total"] += 1
                if a.status == ApprovalStatus.APPROVED:
                    daily[day]["approved"] += 1
                elif a.status == ApprovalStatus.REJECTED:
                    daily[day]["rejected"] += 1

            if a.status in (ApprovalStatus.APPROVED, ApprovalStatus.REJECTED) and a.sla_expires_at:
                latest_approval = None
                for s in a.approval_steps:
                    if s.approved_at:
                        latest_approval = s.approved_at
                if latest_approval:
                    if _parse_iso(latest_approval) > _parse_iso(a.sla_expires_at):
                        stats.sla_breached_count += 1

        stats.daily_stats = list(daily.values())
        stats.daily_stats.sort(key=lambda d: d["date"])

        total_decided = stats.approved + stats.rejected
        if total_decided > 0:
            stats.sla_breach_rate = round(stats.sla_breached_count / total_decided * 100, 2)

        return stats

    def get_sla_stats(self, days: int = 30) -> SLAStats:
        with self._lock:
            approvals = approval_store.list_all()

        stats = SLAStats()
        now = datetime.now()
        cutoff = now - timedelta(days=days)

        response_times: List[float] = []
        by_role_times: Dict[str, List[float]] = {}

        for a in approvals:
            if _parse_iso(a.created_at) < cutoff:
                continue
            if a.status not in (ApprovalStatus.APPROVED, ApprovalStatus.REJECTED):
                continue

            created = _parse_iso(a.created_at)
            finished = None
            for s in a.approval_steps:
                if s.approved_at:
                    t = _parse_iso(s.approved_at)
                    if finished is None or t > finished:
                        finished = t
                    response_seconds = (t - created).total_seconds()
                    response_times.append(response_seconds)
                    role_key = s.role.value
                    if role_key not in by_role_times:
                        by_role_times[role_key] = []
                    by_role_times[role_key].append(response_seconds)

            if finished and a.sla_expires_at:
                stats.total_approvals += 1
                if finished <= _parse_iso(a.sla_expires_at):
                    stats.on_time += 1
                else:
                    stats.breached += 1

        if stats.total_approvals > 0:
            stats.breach_rate = round(stats.breached / stats.total_approvals * 100, 2)

        if response_times:
            stats.avg_response_time_seconds = round(sum(response_times) / len(response_times), 2)
            sorted_times = sorted(response_times)
            n = len(sorted_times)
            stats.p50_response_time_seconds = sorted_times[int(n * 0.5)] if n > 0 else 0
            stats.p95_response_time_seconds = sorted_times[int(n * 0.95)] if n > 0 else 0
            stats.p99_response_time_seconds = sorted_times[int(n * 0.99)] if n > 0 else 0

        for role, times in by_role_times.items():
            if times:
                stats.by_role[role] = {
                    "count": len(times),
                    "avg": round(sum(times) / len(times), 2),
                    "p50": sorted(times)[int(len(times) * 0.5)],
                    "p95": sorted(times)[int(len(times) * 0.95)],
                }

        return stats


audit_log_store = AuditLogStore()


def create_audit_entry(
    requester: str,
    action: str,
    target_type: str,
    target_id: str,
    command_preview: str,
    server_ids: Optional[List[str]] = None,
    server_names: Optional[List[str]] = None,
    risk_level: RiskLevel = RiskLevel.LOW,
    risk_score: int = 0,
    approval_id: Optional[str] = None,
    approval_status: Optional[str] = None,
    task_ids: Optional[List[str]] = None,
    execution_status: Optional[str] = None,
    exit_code: Optional[int] = None,
    output_preview: str = "",
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> AuditLogEntry:
    entry = AuditLogEntry(
        id=f"audit-{uuid.uuid4().hex}",
        timestamp=_now_iso(),
        requester=requester,
        action=action,
        target_type=target_type,
        target_id=target_id,
        command_preview=command_preview[:500],
        server_ids=server_ids or [],
        server_names=server_names or [],
        risk_level=risk_level,
        risk_score=risk_score,
        approval_id=approval_id,
        approval_status=approval_status,
        task_ids=task_ids or [],
        execution_status=execution_status,
        exit_code=exit_code,
        output_preview=output_preview[:500],
        ip_address=ip_address,
        user_agent=user_agent,
        details=details or {},
    )
    audit_log_store.add(entry)
    return entry
