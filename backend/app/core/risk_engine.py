import re
from typing import List, Tuple, Optional
from datetime import datetime

from ..models import (
    RiskAssessment,
    RiskFactor,
    RiskLevel,
)
from ..config import settings, ServerConfig


DANGEROUS_KEYWORDS: List[RiskFactor] = [
    RiskFactor(keyword=r"\brm\s+-rf\b", category="data_loss", weight=40, description="递归强制删除，可能导致数据丢失"),
    RiskFactor(keyword=r"\brm\s+-r\b", category="data_loss", weight=25, description="递归删除目录"),
    RiskFactor(keyword=r"\brm\s+-f\b", category="data_loss", weight=15, description="强制删除文件"),
    RiskFactor(keyword=r"\brm\s+/\b", category="data_loss", weight=50, description="删除根目录，极度危险"),
    RiskFactor(keyword=r"\brm\s+--no-preserve-root\b", category="data_loss", weight=50, description="删除根目录不保护，极度危险"),
    RiskFactor(keyword=r"\bdd\s+if=/dev/(zero|urandom|random)\s+of=/dev/", category="data_loss", weight=45, description="磁盘覆盖操作，破坏数据"),
    RiskFactor(keyword=r"\bdd\s+of=/dev/(sd|hd|vd|nvme)", category="data_loss", weight=45, description="直接写入磁盘设备，破坏数据"),
    RiskFactor(keyword=r"\bmkfs\b", category="data_loss", weight=45, description="格式化文件系统，数据丢失"),
    RiskFactor(keyword=r"\bmke2fs\b", category="data_loss", weight=45, description="创建ext文件系统，数据丢失"),
    RiskFactor(keyword=r"\bmkfs\.ext[234]\b", category="data_loss", weight=45, description="格式化ext文件系统"),
    RiskFactor(keyword=r"\bmkfs\.xfs\b", category="data_loss", weight=45, description="格式化XFS文件系统"),
    RiskFactor(keyword=r"\bmkfs\.btrfs\b", category="data_loss", weight=45, description="格式化Btrfs文件系统"),
    RiskFactor(keyword=r"\bfdisk\b", category="data_loss", weight=35, description="磁盘分区操作，可能破坏数据"),
    RiskFactor(keyword=r"\bparted\b", category="data_loss", weight=35, description="分区编辑工具"),
    RiskFactor(keyword=r"\bgdisk\b", category="data_loss", weight=35, description="GPT分区工具"),
    RiskFactor(keyword=r"\bcfdisk\b", category="data_loss", weight=35, description="Curses分区工具"),
    RiskFactor(keyword=r"\bsfdisk\b", category="data_loss", weight=35, description="脚本化分区工具"),
    RiskFactor(keyword=r"\bwipefs\b", category="data_loss", weight=40, description="擦除文件系统签名"),
    RiskFactor(keyword=r"\bshred\b", category="data_loss", weight=30, description="安全擦除文件"),
    RiskFactor(keyword=r"\bchmod\s+[-+]?[0-7]{3,4}\s+/\b", category="system_modification", weight=35, description="修改根目录权限"),
    RiskFactor(keyword=r"\bchmod\s+-R\s+[-+]?[0-7]{3,4}\s+/etc\b", category="system_modification", weight=30, description="递归修改/etc权限"),
    RiskFactor(keyword=r"\bchown\s+-R\s+.*\s+/\b", category="system_modification", weight=40, description="递归修改根目录所有者"),
    RiskFactor(keyword=r"\bchown\s+-R\s+.*\s+/etc\b", category="system_modification", weight=30, description="递归修改/etc所有者"),
    RiskFactor(keyword=r"\bsudo\b", category="privilege_escalation", weight=15, description="使用sudo提权"),
    RiskFactor(keyword=r"\bsu\s+-\b", category="privilege_escalation", weight=20, description="切换到root用户"),
    RiskFactor(keyword=r"\bpasswd\b", category="privilege_escalation", weight=15, description="修改密码"),
    RiskFactor(keyword=r"\buser(mod|add|del)\b", category="privilege_escalation", weight=20, description="用户管理操作"),
    RiskFactor(keyword=r"\bgroup(mod|add|del)\b", category="privilege_escalation", weight=15, description="用户组管理"),
    RiskFactor(keyword=r"\bvisudo\b", category="privilege_escalation", weight=25, description="编辑sudoers配置"),
    RiskFactor(keyword=r"\biptables\b", category="network_access", weight=20, description="修改防火墙规则"),
    RiskFactor(keyword=r"\bnft\b", category="network_access", weight=20, description="nftables防火墙操作"),
    RiskFactor(keyword=r"\bufw\b", category="network_access", weight=20, description="UFW防火墙操作"),
    RiskFactor(keyword=r"\bfirewall-cmd\b", category="network_access", weight=20, description="firewalld操作"),
    RiskFactor(keyword=r"\bsshd?_(config|restart|reload)\b", category="network_access", weight=20, description="SSH服务配置修改"),
    RiskFactor(keyword=r"\bsystemctl\s+(stop|disable|mask)\s+(sshd|ssh|firewalld|iptables)\b", category="network_access", weight=25, description="停止安全相关服务"),
    RiskFactor(keyword=r"\bif(config|down|up)\b", category="network_access", weight=15, description="网络接口操作"),
    RiskFactor(keyword=r"\bip\s+link\s+set\b", category="network_access", weight=15, description="网络链路配置"),
    RiskFactor(keyword=r"\broute\b", category="network_access", weight=15, description="路由表操作"),
    RiskFactor(keyword=r"\bcurl\s+.*\|\s*(ba|sh|zsh)\b", category="code_execution", weight=30, description="从网络下载并执行脚本"),
    RiskFactor(keyword=r"\bwget\s+.*\|\s*(ba|sh|zsh)\b", category="code_execution", weight=30, description="从网络下载并执行脚本"),
    RiskFactor(keyword=r"\b>\s*/etc/", category="system_modification", weight=25, description="覆盖写入系统配置文件"),
    RiskFactor(keyword=r"\b>>\s*/etc/", category="system_modification", weight=15, description="追加写入系统配置文件"),
    RiskFactor(keyword=r"\b>\s+/var/log/", category="data_loss", weight=15, description="清空日志文件"),
    RiskFactor(keyword=r"\bkill\s+-9\s+1\b", category="system_modification", weight=40, description="终止init进程，导致系统崩溃"),
    RiskFactor(keyword=r"\breboot\b", category="system_modification", weight=20, description="重启系统"),
    RiskFactor(keyword=r"\bshutdown\b", category="system_modification", weight=20, description="关机"),
    RiskFactor(keyword=r"\bhalt\b", category="system_modification", weight=20, description="停机"),
    RiskFactor(keyword=r"\bpivot_root\b", category="system_modification", weight=30, description="切换根文件系统"),
    RiskFactor(keyword=r"\bchroot\b", category="system_modification", weight=15, description="chroot操作"),
]


class RiskAssessmentEngine:
    def __init__(self):
        self._compiled_patterns: List[Tuple[re.Pattern, RiskFactor]] = []
        for factor in DANGEROUS_KEYWORDS:
            try:
                pattern = re.compile(factor.keyword, re.IGNORECASE)
                self._compiled_patterns.append((pattern, factor))
            except re.error:
                pass

    def _analyze_content(self, content: str) -> Tuple[int, List[RiskFactor], dict]:
        if not content:
            return 0, [], {}

        total_score = 0
        matched: List[RiskFactor] = []
        risk_flags = {
            "data_loss_risk": False,
            "system_modification_risk": False,
            "privilege_escalation_risk": False,
            "network_access_risk": False,
        }
        category_map = {
            "data_loss": "data_loss_risk",
            "system_modification": "system_modification_risk",
            "privilege_escalation": "privilege_escalation_risk",
            "network_access": "network_access_risk",
            "code_execution": "system_modification_risk",
        }

        seen_keywords = set()
        for pattern, factor in self._compiled_patterns:
            if pattern.search(content) and factor.keyword not in seen_keywords:
                seen_keywords.add(factor.keyword)
                total_score += factor.weight
                matched.append(factor)
                flag = category_map.get(factor.category)
                if flag:
                    risk_flags[flag] = True

        return total_score, matched, risk_flags

    def _determine_level(self, score: int, server_count: int) -> RiskLevel:
        multiplier = 1.0
        if server_count >= 10:
            multiplier = 1.5
        elif server_count >= 5:
            multiplier = 1.2
        elif server_count >= 3:
            multiplier = 1.1

        adjusted_score = score * multiplier

        if adjusted_score >= 60:
            return RiskLevel.CRITICAL
        elif adjusted_score >= 40:
            return RiskLevel.HIGH
        elif adjusted_score >= 20:
            return RiskLevel.MEDIUM
        else:
            return RiskLevel.LOW

    def _get_approval_level(self, level: RiskLevel) -> Tuple[bool, str]:
        if level == RiskLevel.CRITICAL:
            return True, "critical_approval"
        elif level == RiskLevel.HIGH:
            return True, "high_approval"
        elif level == RiskLevel.MEDIUM:
            return True, "medium_approval"
        else:
            return False, "none"

    def _generate_impact_description(
        self,
        score: int,
        level: RiskLevel,
        matched: List[RiskFactor],
        server_count: int,
        server_names: List[str],
    ) -> str:
        parts = []

        level_desc = {
            RiskLevel.LOW: "低风险",
            RiskLevel.MEDIUM: "中等风险",
            RiskLevel.HIGH: "高风险",
            RiskLevel.CRITICAL: "极高风险",
        }
        parts.append(f"风险等级: {level_desc.get(level, '未知')} (评分: {score})")

        if matched:
            unique_cats = list(set(f.category for f in matched))
            cat_desc = {
                "data_loss": "数据丢失风险",
                "system_modification": "系统修改风险",
                "privilege_escalation": "权限提升风险",
                "network_access": "网络访问风险",
                "code_execution": "代码执行风险",
            }
            cat_names = [cat_desc.get(c, c) for c in unique_cats]
            parts.append(f"涉及风险类型: {', '.join(cat_names)}")

            high_risk_items = [f.description for f in matched if f.weight >= 30]
            if high_risk_items:
                parts.append("高危操作: " + "; ".join(high_risk_items[:5]))

        parts.append(f"影响服务器数量: {server_count} 台")
        if server_names:
            preview = server_names[:5]
            extra = server_count - len(preview)
            if extra > 0:
                parts.append(f"涉及服务器: {', '.join(preview)} 等 {server_count} 台")
            else:
                parts.append(f"涉及服务器: {', '.join(preview)}")

        if level in (RiskLevel.HIGH, RiskLevel.CRITICAL):
            parts.append("警告: 此操作可能导致严重后果，请仔细确认后再执行")

        return "\n".join(parts)

    def _estimate_execution_time(self, command: str, script_content: Optional[str], server_count: int) -> str:
        content = command + (script_content or "")
        base_seconds = 5
        if server_count > 10:
            base_seconds += (server_count - 10) * 2
        if len(content) > 5000:
            base_seconds += 10
        if any(k in content.lower() for k in ["dd ", "mkfs", "shred", "scp ", "rsync "]):
            base_seconds += 30
        if base_seconds < 60:
            return f"约 {base_seconds} 秒"
        minutes = base_seconds / 60
        return f"约 {minutes:.1f} 分钟"

    def assess_command(
        self,
        command: str,
        server_ids: List[str],
    ) -> RiskAssessment:
        servers: List[ServerConfig] = []
        for sid in server_ids:
            srv = settings.get_server(sid)
            if srv:
                servers.append(srv)

        server_names = [s.name for s in servers]
        server_count = len(servers)

        score, matched, risk_flags = self._analyze_content(command)
        level = self._determine_level(score, server_count)
        requires_approval, approval_level = self._get_approval_level(level)
        impact_desc = self._generate_impact_description(score, level, matched, server_count, server_names)
        exec_time_est = self._estimate_execution_time(command, None, server_count)

        return RiskAssessment(
            score=score,
            level=level,
            matched_keywords=matched,
            requires_approval=requires_approval,
            approval_level=approval_level,
            impact_description=impact_desc,
            affected_servers=server_count,
            affected_server_names=server_names,
            execution_time_estimate=exec_time_est,
            data_loss_risk=risk_flags["data_loss_risk"],
            system_modification_risk=risk_flags["system_modification_risk"],
            privilege_escalation_risk=risk_flags["privilege_escalation_risk"],
            network_access_risk=risk_flags["network_access_risk"],
        )

    def assess_script(
        self,
        script_content: str,
        command: str,
        server_ids: List[str],
    ) -> RiskAssessment:
        servers: List[ServerConfig] = []
        for sid in server_ids:
            srv = settings.get_server(sid)
            if srv:
                servers.append(srv)

        server_names = [s.name for s in servers]
        server_count = len(servers)

        full_content = command + "\n" + script_content
        score, matched, risk_flags = self._analyze_content(full_content)
        level = self._determine_level(score, server_count)
        requires_approval, approval_level = self._get_approval_level(level)
        impact_desc = self._generate_impact_description(score, level, matched, server_count, server_names)
        exec_time_est = self._estimate_execution_time(command, script_content, server_count)

        return RiskAssessment(
            score=score,
            level=level,
            matched_keywords=matched,
            requires_approval=requires_approval,
            approval_level=approval_level,
            impact_description=impact_desc,
            affected_servers=server_count,
            affected_server_names=server_names,
            execution_time_estimate=exec_time_est,
            data_loss_risk=risk_flags["data_loss_risk"],
            system_modification_risk=risk_flags["system_modification_risk"],
            privilege_escalation_risk=risk_flags["privilege_escalation_risk"],
            network_access_risk=risk_flags["network_access_risk"],
        )


risk_engine = RiskAssessmentEngine()
