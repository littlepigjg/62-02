from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse

from ..models import (
    ApprovalRequest,
    ApprovalActionRequest,
    ApprovalStatus,
    ApproverRole,
    ApprovalType,
    CommandExecuteRequest,
    ScriptExecuteRequest,
    RiskAssessment,
    AuditLogQuery,
    AuditLogQueryResult,
    ApprovalStats,
    SLAStats,
    ExecutionResult,
    RunningTaskMonitor,
    AbortTaskRequest,
)
from ..core.risk_engine import risk_engine
from ..core.approval_manager import approval_manager
from ..core.approval_store import (
    approval_store,
    audit_log_store,
    create_audit_entry,
)
from ..core.scheduler import scheduler
from ..config import settings

router = APIRouter(prefix="/approval", tags=["Approval"])


def _get_server_names(server_ids: List[str]) -> List[str]:
    names = []
    for sid in server_ids:
        srv = settings.get_server(sid)
        if srv:
            names.append(srv.name)
    return names


def _execute_approved(approval: ApprovalRequest) -> List[ExecutionResult]:
    if approval.task_type == "command":
        results = scheduler.execute_command(
            server_ids=approval.server_ids,
            command=approval.command,
            timeout=approval.timeout,
            env=approval.env,
        )
    else:
        results = scheduler.execute_script(
            server_ids=approval.server_ids,
            script_content=approval.script_content or "",
            script_name=approval.script_name or "script.sh",
            interpreter=approval.interpreter or "bash",
            args=approval.args,
            timeout=approval.timeout,
        )
    approval.task_ids = [r.task_id for r in results]
    approval_store.save(approval)

    create_audit_entry(
        requester=approval.requester,
        action="execute_approved",
        target_type=approval.task_type,
        target_id=approval.id,
        command_preview=approval.command[:200],
        server_ids=approval.server_ids,
        server_names=approval.server_names,
        risk_level=approval.risk_assessment.level,
        risk_score=approval.risk_assessment.score,
        approval_id=approval.id,
        approval_status="approved_executed",
        task_ids=approval.task_ids,
        execution_status="started",
    )
    return results


@router.post("/assess/command", response_model=RiskAssessment)
async def assess_command(req: CommandExecuteRequest):
    return risk_engine.assess_command(req.command, req.server_ids)


@router.post("/assess/script", response_model=RiskAssessment)
async def assess_script(req: ScriptExecuteRequest):
    display_cmd = f"{req.interpreter} {req.script_name or 'script.sh'}"
    return risk_engine.assess_script(req.script_content, display_cmd, req.server_ids)


@router.post("/create/command", response_model=ApprovalRequest)
async def create_command_approval(req: CommandExecuteRequest, request: Request):
    valid_ids = []
    for sid in req.server_ids:
        if settings.get_server(sid):
            valid_ids.append(sid)
    if not valid_ids:
        raise HTTPException(status_code=400, detail="No valid servers specified")

    risk = risk_engine.assess_command(req.command, valid_ids)
    server_names = _get_server_names(valid_ids)

    approval = approval_manager.create_command_approval(
        requester=req.requester,
        command=req.command,
        server_ids=valid_ids,
        server_names=server_names,
        risk_assessment=risk,
        timeout=req.timeout,
        env=req.env,
        reason=req.reason or "",
    )

    approval_manager.register_execution_handler(approval.id, _execute_approved)

    return approval


@router.post("/create/script", response_model=ApprovalRequest)
async def create_script_approval(req: ScriptExecuteRequest):
    valid_ids = []
    for sid in req.server_ids:
        if settings.get_server(sid):
            valid_ids.append(sid)
    if not valid_ids:
        raise HTTPException(status_code=400, detail="No valid servers specified")

    display_cmd = f"{req.interpreter} {req.script_name or 'script.sh'}"
    risk = risk_engine.assess_script(req.script_content, display_cmd, valid_ids)
    server_names = _get_server_names(valid_ids)

    approval = approval_manager.create_script_approval(
        requester=req.requester,
        command=display_cmd,
        script_content=req.script_content,
        script_name=req.script_name or "script.sh",
        interpreter=req.interpreter,
        args=req.args,
        server_ids=valid_ids,
        server_names=server_names,
        risk_assessment=risk,
        timeout=req.timeout,
        reason=req.reason or "",
    )

    approval_manager.register_execution_handler(approval.id, _execute_approved)

    return approval


@router.post("/action", response_model=ApprovalRequest)
async def approve_or_reject(action_req: ApprovalActionRequest):
    result = approval_manager.process_approval_action(action_req)
    if not result:
        raise HTTPException(status_code=404, detail="Approval request not found")
    return result


@router.post("/cancel/{approval_id}", response_model=ApprovalRequest)
async def cancel_approval(approval_id: str, cancelled_by: str = Query(...), reason: str = Query("")):
    result = approval_manager.cancel_approval(approval_id, cancelled_by, reason)
    if not result:
        raise HTTPException(status_code=404, detail="Approval request not found")
    return result


@router.get("/list", response_model=List[ApprovalRequest])
async def list_approvals(
    status: Optional[ApprovalStatus] = None,
    requester: Optional[str] = None,
    role: Optional[ApproverRole] = None,
    approver: Optional[str] = None,
    limit: int = 100,
):
    if status == ApprovalStatus.PENDING or (status is None and (role or approver)):
        results = approval_store.list_pending(role=role, approver=approver)
    elif status:
        results = approval_store.list_by_status(status)
    elif requester:
        results = approval_store.list_by_requester(requester)
    else:
        results = approval_store.list_all()
        results.sort(key=lambda r: r.created_at, reverse=True)
    return results[:limit]


@router.get("/{approval_id}", response_model=ApprovalRequest)
async def get_approval(approval_id: str):
    req = approval_store.get(approval_id)
    if not req:
        raise HTTPException(status_code=404, detail="Approval request not found")
    return req


@router.get("/pending/count")
async def get_pending_count(role: Optional[ApproverRole] = None):
    return {"count": approval_manager.get_pending_count(role=role)}


@router.post("/audit/query", response_model=AuditLogQueryResult)
async def query_audit_logs(q: AuditLogQuery):
    return audit_log_store.query(q)


@router.post("/audit/export")
async def export_audit_logs(q: AuditLogQuery):
    csv_data = audit_log_store.export_csv(q)
    return Response(
        content=csv_data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=audit_logs.csv"},
    )


@router.get("/stats/approval", response_model=ApprovalStats)
async def get_approval_stats(days: int = 30):
    return audit_log_store.get_approval_stats(days=days)


@router.get("/stats/sla", response_model=SLAStats)
async def get_sla_stats(days: int = 30):
    return audit_log_store.get_sla_stats(days=days)


@router.get("/tasks/running", response_model=List[RunningTaskMonitor])
async def list_running_tasks():
    tasks = scheduler.list_tasks(limit=200)
    monitors = []
    for t in tasks:
        if t.status in ("running", "pending"):
            from datetime import datetime
            try:
                start = datetime.fromisoformat(t.start_time.isoformat() if hasattr(t.start_time, 'isoformat') else t.start_time)
                duration = (datetime.now() - start).total_seconds()
            except Exception:
                duration = 0.0
            monitors.append(RunningTaskMonitor(
                task_id=t.task_id,
                server_id=t.server_id,
                server_name=t.server_name,
                command=t.command[:200],
                status=t.status,
                start_time=t.start_time.isoformat() if hasattr(t.start_time, 'isoformat') else t.start_time,
                duration_seconds=round(duration, 2),
                requester="",
                can_abort=t.status == "running",
            ))
    return monitors


@router.post("/tasks/abort")
async def abort_task(abort_req: AbortTaskRequest):
    task = scheduler.get_task(abort_req.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    result = scheduler.abort_task(abort_req.task_id)
    create_audit_entry(
        requester=abort_req.aborter,
        action="task_aborted",
        target_type="task",
        target_id=abort_req.task_id,
        command_preview=task.command[:200],
        server_ids=[task.server_id],
        server_names=[task.server_name],
        task_ids=[abort_req.task_id],
        execution_status="aborted",
        details={"reason": abort_req.reason or ""},
    )
    return {"success": result, "task_id": abort_req.task_id}
