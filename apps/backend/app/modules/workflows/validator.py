"""Deterministic DAG topology, node/edge validation, and cycle detection for Praxia Flow."""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

from app.modules.workflows.models import Workflow, WorkflowEdge, WorkflowNode

SUPPORTED_TRIGGER_KINDS = frozenset(
    {
        "manual_trigger",
        "schedule_trigger",
        "webhook_trigger",
        "document_uploaded",
        "dataset_created",
    }
)
SUPPORTED_ACTION_KINDS = frozenset(
    {
        "process_document",
        "summarize_document",
        "extract_information",
        "classify_content",
        "generate_text",
        "run_analysis",
        "execute_agent",
        "generate_report",
        "send_email",
        "http_request",
    }
)
SUPPORTED_LOGIC_KINDS = frozenset({"condition", "branch", "delay", "approval"})
ALL_SUPPORTED_NODE_KINDS = SUPPORTED_TRIGGER_KINDS | SUPPORTED_ACTION_KINDS | SUPPORTED_LOGIC_KINDS


@dataclass(frozen=True, slots=True)
class ValidationIssue:
    code: str
    message: str
    node_key: str | None = None


def validate_workflow_graph(
    workflow: Workflow,
    nodes: list[WorkflowNode],
    edges: list[WorkflowEdge],
) -> tuple[bool, list[ValidationIssue], list[str]]:
    """Validate node kinds, required config, edge references, and DAG acyclicity."""
    issues: list[ValidationIssue] = []
    if not nodes:
        issues.append(ValidationIssue(code="EMPTY_WORKFLOW", message="Workflow contains no nodes"))
        return False, issues, []

    node_by_key: dict[str, WorkflowNode] = {}
    for node in nodes:
        if node.node_key in node_by_key:
            issues.append(
                ValidationIssue(
                    code="DUPLICATE_NODE_KEY",
                    message=f"Duplicate node key '{node.node_key}'",
                    node_key=node.node_key,
                )
            )
        node_by_key[node.node_key] = node

        if node.kind not in ALL_SUPPORTED_NODE_KINDS:
            issues.append(
                ValidationIssue(
                    code="UNSUPPORTED_NODE_KIND",
                    message=f"Node '{node.label}' uses unsupported kind '{node.kind}'",
                    node_key=node.node_key,
                )
            )
            continue

        expected_cat = (
            "trigger"
            if node.kind in SUPPORTED_TRIGGER_KINDS
            else ("logic" if node.kind in SUPPORTED_LOGIC_KINDS else "action")
        )
        if node.category != expected_cat:
            issues.append(
                ValidationIssue(
                    code="INVALID_NODE_CATEGORY",
                    message=(
                        f"Node '{node.label}' category '{node.category}' "
                        f"mismatches kind '{node.kind}'"
                    ),
                    node_key=node.node_key,
                )
            )

        cfg: dict[str, Any] = dict(node.config_json or {})
        if node.kind == "http_request":
            url = str(cfg.get("url", "")).strip()
            parsed = urlparse(url) if url else None
            if not url or not parsed or parsed.scheme not in {"http", "https"} or not parsed.netloc:
                issues.append(
                    ValidationIssue(
                        code="INVALID_HTTP_CONFIG",
                        message=f"HTTP node '{node.label}' requires a valid HTTP/HTTPS URL",
                        node_key=node.node_key,
                    )
                )

    trigger_nodes = [n for n in nodes if n.kind in SUPPORTED_TRIGGER_KINDS]
    if not trigger_nodes:
        issues.append(
            ValidationIssue(
                code="MISSING_TRIGGER",
                message="Workflow must contain at least one trigger node",
            )
        )

    # Validate edge integrity and build Kahn adjacency list
    adjacency: dict[str, list[str]] = defaultdict(list)
    indegree: dict[str, int] = {n.node_key: 0 for n in nodes}

    for edge in edges:
        if edge.source_node_key not in node_by_key or edge.target_node_key not in node_by_key:
            issues.append(
                ValidationIssue(
                    code="INVALID_EDGE_REFERENCE",
                    message=(
                        f"Edge '{edge.edge_key}' references unknown node(s): "
                        f"'{edge.source_node_key}' -> '{edge.target_node_key}'"
                    ),
                )
            )
            continue
        if edge.source_node_key == edge.target_node_key:
            issues.append(
                ValidationIssue(
                    code="SELF_LOOP_EDGE",
                    message=f"Self-loop detected on node '{edge.source_node_key}'",
                    node_key=edge.source_node_key,
                )
            )
            continue
        adjacency[edge.source_node_key].append(edge.target_node_key)
        indegree[edge.target_node_key] += 1

    queue: deque[str] = deque(key for key, deg in indegree.items() if deg == 0)
    topo_order: list[str] = []
    while queue:
        curr = queue.popleft()
        topo_order.append(curr)
        for nxt in adjacency[curr]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)

    if len(topo_order) != len(node_by_key):
        issues.append(
            ValidationIssue(
                code="CYCLE_DETECTED",
                message="Workflow graph contains a dependency cycle",
            )
        )

    return len(issues) == 0, issues, topo_order
