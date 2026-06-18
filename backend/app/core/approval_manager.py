import uuid
import threading
import time
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any, Callable

from ..models import (
    ApprovalRequest,
    ApprovalStep,
    ApprovalStatus,
    ApprovalType,
    ApproverRole,
    RiskLevel,
    RiskAssessment,
    ApprovalActionRequest,
)
from .approval_store import approval_store, create_audit_entry


def _now_iso() -> str:
    return datetime.now().isoformat()


def _parse_iso(s: str) -> datetime:
    try:
        return datetime.fromisoformat(s)
    except Exception:
        return datetime.now()


def _gen_id(prefix: str = "apr") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


SLA_HOURS_BY_RISK = {
    RiskLevel.LOW: 24,
    RiskLevel.MEDIUM: 8,
    RiskLevel.HIGH: 4,
    RiskLevel.CRITICAL: 1,
}

SLA_HOURS_BY_STEP = {
    ApproverRole.SUPERVISOR: 4,
    ApproverRole.SECURITY_OFFICER: 2,
    ApproverRole.ADMIN: 1,
}


def _build_approval_steps(
    risk_level: RiskLevel,
    approval_type: ApprovalType,
) -> List[ApprovalStep]:
    steps: List[ApprovalStep] = []

    if risk_level in (RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL):
        steps.append(ApprovalStep(
            id=_gen_id("step"),
            role=ApproverRole.SUPERVISOR,
            order=0,
        ))

    if risk_level in (RiskLevel.HIGH, RiskLevel.CRITICAL):
        steps.append(ApprovalStep(
            id=_gen_id("step"),
            role=ApproverRole.SECURITY_OFFICER,
            order=1,
        ))

    if risk_level == RiskLevel.CRITICAL:
        steps.append(ApprovalStep(
            id=_gen_id("step"),
            role=ApproverRole.ADMIN,
            order=2,
        ))

    if not steps:
        steps.append(ApprovalStep(
            id=_gen_id("step"),
            role=ApproverRole.SUPERVISOR,
            order=0,
        ))

    return steps


def _apply_sla_deadlines(
    steps: List[ApprovalStep],
    risk_level: RiskLevel,
    approval_type: ApprovalType,
    created_at: datetime,
) -> None:
    total_hours = SLA_HOURS_BY_RISK.get(risk_level, 24)

    if approval_type == ApprovalType.SERIAL:
        per_step = max(1, total_hours // max(1, len(steps)))
        current = created_at
        for step in steps:
            step_hours = SLA_HOURS_BY_STEP.get(step.role, per_step)
            current = current + timedelta(hours=step_hours)
            step.sla_deadline = current.isoformat()
    else:
        deadline = created_at + timedelta(hours=total_hours)
        for step in steps:
            step.sla_deadline = deadline.isoformat()


class ApprovalManager:
    def __init__(self):
        self._lock = threading.RLock()
        self._execution_handlers: Dict[str, Callable] = {}
        self._start_sla_monitor()

    def _start_sla_monitor(self) -> None:
        def _monitor():
            while True:
                try:
                    self._check_sla_expirations()
                except Exception:
                    pass
                time.sleep(60)

        t = threading.Thread(target=_monitor, daemon=True, name="approval-sla-monitor")
        t.start()

    def _check_sla_expirations(self) -> None:
        now = datetime.now()
        pending = approval_store.list_pending()
        for req in pending:
            if not req.sla_expires_at:
                continue
            if now > _parse_iso(req.sla_expires_at):
                with self._lock:
                    fresh = approval_store.get(req.id)
                    if fresh and fresh.status == ApprovalStatus.PENDING:
                        fresh.status = ApprovalStatus.EXPIRED
                        for step in fresh.approval_steps:
                            if step.status == ApprovalStatus.PENDING:
                                step.status = ApprovalStatus.EXPIRED
                        approval_store.save(fresh)
                        create_audit_entry(
                            requester="system",
                            action="approval_expired",
                            target_type="approval",
                            target_id=fresh.id,
                            command_preview=fresh.command[:200],
                            server_ids=fresh.server_ids,
                            server_names=fresh.server_names,
                            risk_level=fresh.risk_assessment.level,
                            risk_score=fresh.risk_assessment.score,
                            approval_id=fresh.id,
                            approval_status="expired",
                            details={"reason": "SLA timeout"},
                        )

    def register_execution_handler(self, approval_id: str, handler: Callable) -> None:
        with self._lock:
            self._execution_handlers[approval_id] = handler

    def create_command_approval(
        self,
        requester: str,
        command: str,
        server_ids: List[str],
        server_names: List[str],
        risk_assessment: RiskAssessment,
        timeout: int = 300,
        env: Optional[Dict[str, str]] = None,
        reason: str = "",
        approval_type: ApprovalType = ApprovalType.SERIAL,
    ) -> ApprovalRequest:
        created_at = datetime.now()
        steps = _build_approval_steps(risk_assessment.level, approval_type)
        _apply_sla_deadlines(steps, risk_assessment.level, approval_type, created_at)

        total_sla_hours = SLA_HOURS_BY_RISK.get(risk_assessment.level, 24)

        req = ApprovalRequest(
            id=_gen_id("apr"),
            task_type="command",
            command=command,
            server_ids=server_ids,
            server_names=server_names,
            timeout=timeout,
            env=env or {},
            requester=requester,
            reason=reason,
            risk_assessment=risk_assessment,
            approval_type=approval_type,
            approval_steps=steps,
            created_at=created_at.isoformat(),
            sla_expires_at=(created_at + timedelta(hours=total_sla_hours)).isoformat(),
        )
        approval_store.save(req)

        create_audit_entry(
            requester=requester,
            action="create_approval",
            target_type="command",
            target_id=req.id,
            command_preview=command[:200],
            server_ids=server_ids,
            server_names=server_names,
            risk_level=risk_assessment.level,
            risk_score=risk_assessment.score,
            approval_id=req.id,
            approval_status="pending",
            details={
                "task_type": "command",
                "approval_steps": len(steps),
                "approval_type": approval_type.value,
            },
        )
        return req

    def create_script_approval(
        self,
        requester: str,
        command: str,
        script_content: str,
        script_name: str,
        interpreter: str,
        args: List[str],
        server_ids: List[str],
        server_names: List[str],
        risk_assessment: RiskAssessment,
        timeout: int = 300,
        reason: str = "",
        approval_type: ApprovalType = ApprovalType.SERIAL,
    ) -> ApprovalRequest:
        created_at = datetime.now()
        steps = _build_approval_steps(risk_assessment.level, approval_type)
        _apply_sla_deadlines(steps, risk_assessment.level, approval_type, created_at)

        total_sla_hours = SLA_HOURS_BY_RISK.get(risk_assessment.level, 24)

        req = ApprovalRequest(
            id=_gen_id("apr"),
            task_type="script",
            command=command,
            script_name=script_name,
            script_content=script_content,
            interpreter=interpreter,
            args=args,
            server_ids=server_ids,
            server_names=server_names,
            timeout=timeout,
            requester=requester,
            reason=reason,
            risk_assessment=risk_assessment,
            approval_type=approval_type,
            approval_steps=steps,
            created_at=created_at.isoformat(),
            sla_expires_at=(created_at + timedelta(hours=total_sla_hours)).isoformat(),
        )
        approval_store.save(req)

        create_audit_entry(
            requester=requester,
            action="create_approval",
            target_type="script",
            target_id=req.id,
            command_preview=f"{interpreter} {script_name}",
            server_ids=server_ids,
            server_names=server_names,
            risk_level=risk_assessment.level,
            risk_score=risk_assessment.score,
            approval_id=req.id,
            approval_status="pending",
            details={
                "task_type": "script",
                "script_name": script_name,
                "approval_steps": len(steps),
                "approval_type": approval_type.value,
            },
        )
        return req

    def process_approval_action(self, action_req: ApprovalActionRequest) -> Optional[ApprovalRequest]:
        with self._lock:
            req = approval_store.get(action_req.approval_id)
            if not req:
                return None
            if req.status != ApprovalStatus.PENDING:
                return req

            now = _now_iso()
            approved_all = False
            rejected = False

            if req.approval_type == ApprovalType.SERIAL:
                current_idx = req.current_step_index
                if current_idx >= len(req.approval_steps):
                    approved_all = True
                else:
                    current_step = req.approval_steps[current_idx]
                    if current_step.role != action_req.role:
                        return req

                    current_step.approver = action_req.approver
                    current_step.status = action_req.action
                    current_step.comment = action_req.comment
                    current_step.approved_at = now

                    if action_req.action == ApprovalStatus.REJECTED:
                        rejected = True
                        req.status = ApprovalStatus.REJECTED
                    elif action_req.action == ApprovalStatus.APPROVED:
                        req.current_step_index = current_idx + 1
                        if req.current_step_index >= len(req.approval_steps):
                            approved_all = True
                            req.status = ApprovalStatus.APPROVED
            else:
                step_matched = False
                for step in req.approval_steps:
                    if step.role == action_req.role and step.status == ApprovalStatus.PENDING:
                        step.approver = action_req.approver
                        step.status = action_req.action
                        step.comment = action_req.comment
                        step.approved_at = now
                        step_matched = True
                        break

                if not step_matched:
                    return req

                if action_req.action == ApprovalStatus.REJECTED:
                    rejected = True
                    req.status = ApprovalStatus.REJECTED
                    for s in req.approval_steps:
                        if s.status == ApprovalStatus.PENDING:
                            s.status = ApprovalStatus.CANCELLED
                else:
                    all_approved = all(
                        s.status == ApprovalStatus.APPROVED for s in req.approval_steps
                    )
                    if all_approved:
                        approved_all = True
                        req.status = ApprovalStatus.APPROVED

            approval_store.save(req)

            action_str = "approve" if action_req.action == ApprovalStatus.APPROVED else "reject"
            create_audit_entry(
                requester=action_req.approver,
                action=f"approval_{action_str}",
                target_type="approval",
                target_id=req.id,
                command_preview=req.command[:200],
                server_ids=req.server_ids,
                server_names=req.server_names,
                risk_level=req.risk_assessment.level,
                risk_score=req.risk_assessment.score,
                approval_id=req.id,
                approval_status=req.status.value,
                details={
                    "role": action_req.role.value,
                    "comment": action_req.comment or "",
                },
            )

            if approved_all:
                req.executed_at = now
                approval_store.save(req)
                handler = self._execution_handlers.pop(req.id, None)
                if handler:
                    try:
                        handler(req)
                    except Exception:
                        pass

            return req

    def cancel_approval(self, approval_id: str, cancelled_by: str, reason: str = "") -> Optional[ApprovalRequest]:
        with self._lock:
            req = approval_store.get(approval_id)
            if not req:
                return None
            if req.status != ApprovalStatus.PENDING:
                return req

            req.status = ApprovalStatus.CANCELLED
            req.cancelled_at = _now_iso()
            req.cancelled_by = cancelled_by
            for step in req.approval_steps:
                if step.status == ApprovalStatus.PENDING:
                    step.status = ApprovalStatus.CANCELLED

            approval_store.save(req)

            create_audit_entry(
                requester=cancelled_by,
                action="approval_cancelled",
                target_type="approval",
                target_id=req.id,
                command_preview=req.command[:200],
                server_ids=req.server_ids,
                server_names=req.server_names,
                risk_level=req.risk_assessment.level,
                risk_score=req.risk_assessment.score,
                approval_id=req.id,
                approval_status="cancelled",
                details={"reason": reason},
            )
            return req

    def get_pending_count(self, role: Optional[ApproverRole] = None) -> int:
        return len(approval_store.list_pending(role=role))


approval_manager = ApprovalManager()
