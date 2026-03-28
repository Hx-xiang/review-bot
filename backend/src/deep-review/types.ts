import type { MergeRequestSummary } from '../gitlab/client.js'
import type { SenderContext, Task, TaskRepo } from '../store/taskRepo.js'

export interface DeepReviewTaskSnapshot {
  mrUrl: string
  projectPath: string
  mrIid: number
  sourceBranch: string
  targetBranch: string
  baseSha: string
  headSha: string
  mergeBaseSha: string
}

export const READ_ONLY_COMMANDS = [
  'git status --short',
  'git diff --stat',
  'git diff --name-only',
  'git log --oneline --decorate -n 20',
] as const

export interface DeepReviewContext extends DeepReviewTaskSnapshot {
  mrTitle: string
  workspacePath: string
  changedFiles: readonly string[]
  allowedCommands: readonly string[]
}

export interface DeepReviewGitLabClient {
  getMergeRequestSummary(projectPath: string, iid: number): Promise<MergeRequestSummary>
}

export interface DeepReviewWorkspaceInput {
  taskId: string
  repoUrl: string
  headSha: string
}

export interface DeepReviewWorkspaceHandle {
  path: string
  cleanup(): Promise<void>
}

export interface DeepReviewWorkspaceRunner {
  prepare(input: DeepReviewWorkspaceInput): Promise<DeepReviewWorkspaceHandle>
}

export interface DeepReviewWorkspaceOptions {
  rootDir: string
  timeoutMs?: number
  runGit?: (args: string[], cwd?: string, timeoutMs?: number) => Promise<void>
}

export type DeepReviewSeverity = 'low' | 'medium' | 'high'
export type DeepReviewCategory =
  | 'correctness'
  | 'regression'
  | 'security'
  | 'data_consistency'
  | 'missing_test'

export interface DeepReviewFinding {
  severity: DeepReviewSeverity
  category: DeepReviewCategory
  title: string
  filePath?: string
  line?: number
  evidence: string
  suggestion: string
}

export interface DeepReviewResult {
  summary: string
  riskLevel: DeepReviewSeverity
  overallConfidence: DeepReviewSeverity
  findings: readonly DeepReviewFinding[]
  followUp?: string
}

export class DeepReviewError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'DeepReviewError'
  }
}

export interface ClaudeCodeCommandResult {
  exitCode: number
  stdout: string
  stderr: string
}

export interface ClaudeCodeAdapter {
  run(context: DeepReviewContext): Promise<DeepReviewResult>
}

export interface DeepReviewPublisherTask {
  id: string
  mrUrl: string
  projectPath: string
  mrIid: number
  senderContext?: SenderContext
}

export interface DeepReviewPublishResult {
  ok: boolean
  status: 'success' | 'failed' | 'partial'
  errors: string[]
}

export interface DeepReviewPublisher {
  publish(input: {
    task: DeepReviewPublisherTask
    reviewResult: DeepReviewResult
  }): Promise<DeepReviewPublishResult>
}

export interface DeepReviewEngineDeps {
  task: Task
  repo: TaskRepo
  workspace: DeepReviewWorkspaceRunner
  buildContext: (task: DeepReviewTaskSnapshot, workspacePath: string) => Promise<DeepReviewContext>
  adapter: ClaudeCodeAdapter
  publisher: DeepReviewPublisher
  resolveRepoUrl: (task: DeepReviewTaskSnapshot) => string
}
