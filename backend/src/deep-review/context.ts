import type { DeepReviewContext, DeepReviewGitLabClient, DeepReviewTaskSnapshot } from './types.js'
import { READ_ONLY_COMMANDS } from './types.js'

export { READ_ONLY_COMMANDS } from './types.js'

export async function buildDeepReviewContext(
  task: DeepReviewTaskSnapshot,
  workspacePath: string,
  client: DeepReviewGitLabClient,
): Promise<DeepReviewContext> {
  const summary = await client.getMergeRequestSummary(task.projectPath, task.mrIid)
  const changedFiles = Array.from(new Set(
    summary.changes.map(change => change.new_path || change.old_path),
  ))

  return {
    ...task,
    mrTitle: summary.mergeRequest.title,
    workspacePath,
    changedFiles,
    allowedCommands: [...READ_ONLY_COMMANDS],
  }
}
