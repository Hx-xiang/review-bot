import { createHash } from "node:crypto";

import { evaluateContextBudget } from "../context/context-budget.js";
import { validateFindingEvidence } from "../context/finding-evidence.js";
import { validateRetrievalTraceCoverage } from "../context/retrieval-trace.js";
import { evaluateOutputGuardrail } from "../guardrails/output-guardrail.js";
import { applyReviewPolicy } from "../policies/review-policy.js";

type ReplayTrigger = {
  kind: "replay";
  event: string | null;
  action: string | null;
  delivery_id: string | null;
  command: string | null;
};

type ReplayFixture = {
  repository: string;
  pull_request_number: number;
  base_sha: string;
  head_sha: string;
  trigger: ReplayTrigger;
  requested_by: string;
  diff_files: Array<{
    path: string;
    status: string;
    patch: string;
  }>;
  repo_context: Array<{
    path: string;
    content: string;
  }>;
  finding_confidence?: number;
  published_comment_count?: number;
};

export function runLocalReplay(input: unknown) {
  const fixture = input as ReplayFixture;
  const executionId = `exec_${hash(`${fixture.repository}#${String(fixture.pull_request_number)}`)}`;
  const traceId = `trace_${hash(executionId)}`;

  const reviewTarget = {
    platform: "github" as const,
    repository: fixture.repository,
    pull_request_number: fixture.pull_request_number,
    base_sha: fixture.base_sha,
    head_sha: fixture.head_sha,
    trigger: fixture.trigger,
    requested_by: fixture.requested_by,
  };

  const policy = {
    policy_id: "precision-first",
    version: "v1",
    language: "zh-CN" as const,
    min_confidence: 0.8,
    require_evidence: true,
    allow_nits: false,
    max_comments: 5,
    blocked_paths: [".env", ".env.*", "secrets/**"],
    required_guardrails: ["evidence", "comment_budget", "secret_redaction"],
    allow_publish: true,
    allow_fix_proposal: true,
    allow_memory_write: false,
    metadata: {},
  };

  const execution = {
    execution_id: executionId,
    idempotency_key: [
      "github",
      fixture.repository,
      `pr:${String(fixture.pull_request_number)}`,
      `base:${fixture.base_sha}`,
      `head:${fixture.head_sha}`,
      "trigger:replay",
      "mode:dry-run",
    ].join(":"),
    review_target: reviewTarget,
    status: "succeeded" as const,
    started_at: "2026-04-24T00:00:00.000Z",
    finished_at: "2026-04-24T00:00:01.000Z",
    selected_skills: ["bug-risk-review"],
    selected_policy: policy.policy_id,
    prompt_versions: {},
    schema_versions: {
      execution: "execution.schema.json",
      context_bundle: "context-bundle.schema.json",
      finding: "finding.schema.json",
      review_comment: "review-comment.schema.json",
      execution_report: "execution-report.schema.json",
    },
    cost: { tokens: 0 },
    latency_ms: 1000,
    failure_reason: null,
  };

  const reviewPlan = {
    plan_id: `plan_${hash(executionId)}`,
    execution_id: executionId,
    mode: "dry-run" as const,
    skills: ["bug-risk-review"],
    policy,
    context_budget: {
      max_context_tokens: 60000,
      max_files_read: 30,
      max_related_files: 10,
      max_test_files: 8,
      max_repo_docs: 5,
      max_history_items: 5,
      max_retrieval_depth: 2,
      max_retrieval_time_ms: 60000,
    },
    comment_budget: {
      max_comments: policy.max_comments,
      max_comments_per_file: 3,
    },
    allow_fix_proposal: true,
    trace_enabled: true,
    guardrails: policy.required_guardrails,
  };

  const contextBundle = buildContextBundle(executionId, fixture);
  const contextBudgetDecision = evaluateContextBudget({
    budget: {
      maxContextTokens: reviewPlan.context_budget.max_context_tokens,
      maxFilesRead: reviewPlan.context_budget.max_files_read,
    },
    items: contextBundle.items.map((item) => ({
      sourceRef: item.source_ref,
      tokenEstimate: item.token_estimate,
    })),
  });
  const retrievalTraceDecision = validateRetrievalTraceCoverage({
    contextItems: contextBundle.items.map((item) => ({ contextId: item.context_id })),
    retrievalTrace: contextBundle.retrieval_trace.map((trace) => ({
      contextId: trace.context_id,
    })),
  });
  const policyFinding = {
    finding_id: `finding_${hash(`${executionId}:null-session`)}`,
    skill: "bug-risk-review",
    title: "新增空值返回路径需要确认调用方处理",
    severity: "medium" as const,
    confidence: fixture.finding_confidence ?? 0.86,
    category: "bug-risk",
    file_path: fixture.diff_files[0]?.path ?? "unknown",
    line: 2,
    evidence: [contextBundle.items[0]?.context_id ?? "ctx_missing"],
    reasoning_summary: "diff 新增了 null 返回路径，相关测试只覆盖了有 userId 的路径。",
    suggested_action: "补充无 userId 调用方行为或测试，确认 null 返回不会破坏调用方。",
    should_publish: false,
    suppression_reason: null,
  };
  const [policyDecision] = applyReviewPolicy({
    findings: [
      {
        findingId: policyFinding.finding_id,
        confidence: policyFinding.confidence,
        evidence: policyFinding.evidence,
      },
    ],
    policy: {
      minConfidence: policy.min_confidence,
      requireEvidence: policy.require_evidence,
      maxComments: policy.max_comments,
    },
  });
  const policyAppliedFinding = {
    ...policyFinding,
    should_publish: policyDecision?.shouldPublish ?? false,
    suppression_reason:
      policyDecision && !policyDecision.shouldPublish ? policyDecision.reason : null,
  };
  const guardrailDecision = evaluateOutputGuardrail({
    finding: {
      findingId: policyAppliedFinding.finding_id,
      evidence: policyAppliedFinding.evidence,
    },
    publishedCommentCount: fixture.published_comment_count ?? 0,
    maxComments: policy.max_comments,
  });
  const finding = {
    ...policyAppliedFinding,
    should_publish: policyAppliedFinding.should_publish && guardrailDecision.passed,
    suppression_reason:
      policyAppliedFinding.suppression_reason ??
      (guardrailDecision.passed ? null : "comment_budget_exhausted"),
  };
  const evidenceDecision = validateFindingEvidence({
    contextItems: contextBundle.items.map((item) => ({ contextId: item.context_id })),
    findings: [{ findingId: finding.finding_id, evidence: finding.evidence }],
  });

  const reviewComments = finding.should_publish
    ? [
        {
          comment_id: `comment_${hash(finding.finding_id)}`,
          finding_id: finding.finding_id,
          body: "这里新增了 `null` 返回路径，但现有测试只覆盖有 `userId` 的场景。建议补充无 `userId` 的调用方行为或测试，确认调用方能处理该返回值。",
          file_path: finding.file_path,
          line: 2,
          side: "RIGHT" as const,
          kind: "inline" as const,
        },
      ]
    : [];
  const suppressedCount = finding.should_publish ? 0 : 1;

  const executionReport = {
    execution_id: executionId,
    summary: `本地 replay 生成 1 条候选问题，并发布 ${String(reviewComments.length)} 条 dry-run 评论草稿。`,
    findings_total: 1,
    comments_published: reviewComments.length,
    comments_suppressed: suppressedCount,
    fix_proposals_generated: 0,
    policy_decisions: [policyDecision?.reason ?? "policy_not_evaluated"],
    guardrail_decisions: [
      ...guardrailDecision.decisions,
      ...evidenceDecision.decisions,
      ...contextBudgetDecision.decisions,
      ...retrievalTraceDecision.decisions,
    ],
    cost: { tokens: 0 },
    latency_ms: execution.latency_ms,
    artifacts: [traceId],
  };

  const traceEvents = [
    traceEvent(traceId, executionId, "execution_started", "Local replay execution started"),
    traceEvent(traceId, executionId, "context_retrieved", "Replay fixture context loaded"),
    traceEvent(traceId, executionId, "finding_generated", "Mock bug-risk finding generated"),
    traceEvent(traceId, executionId, "guardrail_decision", "Output guardrails passed"),
    traceEvent(traceId, executionId, "execution_finished", "Local replay execution finished"),
  ];

  return {
    execution,
    reviewPlan,
    contextBundle,
    findings: [finding],
    reviewComments,
    executionReport,
    traceEvents,
  };
}

function buildContextBundle(executionId: string, fixture: ReplayFixture) {
  const diff = fixture.diff_files[0];
  const test = fixture.repo_context[0];
  const diffContextId = `ctx_${hash(`${executionId}:diff`)}`;
  const testContextId = `ctx_${hash(`${executionId}:test`)}`;

  return {
    execution_id: executionId,
    items: [
      {
        context_id: diffContextId,
        source_type: "diff" as const,
        source_ref: diff?.path ?? "unknown",
        layer: "L1_DIFF" as const,
        content: diff?.patch ?? "",
        content_hash: hash(diff?.patch ?? ""),
        token_estimate: 64,
        redaction_state: "safe_to_persist" as const,
      },
      {
        context_id: testContextId,
        source_type: "test" as const,
        source_ref: test?.path ?? "unknown",
        layer: "L4_TESTS" as const,
        content: test?.content ?? "",
        content_hash: hash(test?.content ?? ""),
        token_estimate: 48,
        redaction_state: "safe_to_persist" as const,
      },
    ],
    retrieval_trace: [
      retrievalTrace(
        diffContextId,
        "diff",
        diff?.path ?? "unknown",
        "L1_DIFF",
        "base replay input",
      ),
      retrievalTrace(
        testContextId,
        "test",
        test?.path ?? "unknown",
        "L4_TESTS",
        "related test context from replay fixture",
      ),
    ],
    token_budget_used: 112,
  };
}

function retrievalTrace(
  contextId: string,
  sourceType: string,
  sourceRef: string,
  layer: string,
  reason: string,
) {
  return {
    context_id: contextId,
    source_type: sourceType,
    source_ref: sourceRef,
    layer,
    reason,
    requested_by: "local-replay",
    token_estimate: 64,
    content_hash: hash(`${sourceType}:${sourceRef}`),
    cache_status: "miss" as const,
    redaction_state: "safe_to_persist" as const,
    expires_at: null,
  };
}

function traceEvent(traceId: string, executionId: string, eventType: string, message: string) {
  return {
    trace_id: traceId,
    execution_id: executionId,
    event_id: `event_${hash(`${eventType}:${message}`)}`,
    parent_event_id: null,
    event_type: eventType,
    timestamp: "2026-04-24T00:00:00.000Z",
    message,
    attributes: {},
    redaction_state: "safe_to_persist" as const,
  };
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}
