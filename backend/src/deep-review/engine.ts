import { DeepReviewError, type DeepReviewEngineDeps, type DeepReviewTaskSnapshot } from './types.js'

function toSnapshot(task: DeepReviewEngineDeps['task']): DeepReviewTaskSnapshot {
  if (!task.projectPath || !task.mrIid || !task.headSha || !task.sourceBranch || !task.targetBranch || !task.baseSha || !task.mergeBaseSha) {
    throw new DeepReviewError('snapshot_missing', 'Deep review task snapshot is incomplete')
  }

  return {
    mrUrl: task.mrUrl,
    projectPath: task.projectPath,
    mrIid: task.mrIid,
    sourceBranch: task.sourceBranch,
    targetBranch: task.targetBranch,
    baseSha: task.baseSha,
    headSha: task.headSha,
    mergeBaseSha: task.mergeBaseSha,
  }
}

export async function runDeepReviewTask(deps: DeepReviewEngineDeps): Promise<void> {
  let workspaceHandle: Awaited<ReturnType<typeof deps.workspace.prepare>> | undefined
  let reviewStatus: 'pending' | 'running' | 'success' | 'failed' = 'pending'
  let publishStatus: 'pending' | 'running' | 'success' | 'failed' | 'partial' | 'skipped' = 'pending'

  try {
    const snapshot = toSnapshot(deps.task)
    reviewStatus = 'running'
    publishStatus = 'pending'
    await deps.repo.updateStatus(deps.task.id, 'running', {
      reviewStatus,
      publishStatus,
    })

    workspaceHandle = await deps.workspace.prepare({
      taskId: deps.task.id,
      repoUrl: deps.resolveRepoUrl(snapshot),
      sourceBranch: snapshot.sourceBranch,
      targetBranch: snapshot.targetBranch,
      headSha: snapshot.headSha,
    })

    const context = await deps.buildContext(snapshot, workspaceHandle.path)
    const reviewResult = await deps.adapter.run(context)
    reviewStatus = 'success'
    publishStatus = 'running'
    await deps.repo.updateStatus(deps.task.id, 'running', {
      reviewStatus,
      publishStatus,
    })

    const publishResult = await deps.publisher.publish({
      task: {
        id: deps.task.id,
        mrUrl: deps.task.mrUrl,
        projectPath: snapshot.projectPath,
        mrIid: snapshot.mrIid,
        senderContext: deps.task.senderContext,
      },
      reviewResult,
    })

    if (!publishResult.ok) {
      const failureCode = publishResult.status === 'partial' ? 'publish_partial' : 'publish_failed'
      const failureMessage = publishResult.errors.join('; ')
      publishStatus = publishResult.status
      await deps.repo.updateStatus(deps.task.id, publishResult.status === 'partial' ? 'partial' : 'failed', {
        ...reviewResult,
        reviewStatus,
        publishStatus,
        publishErrors: publishResult.errors,
        failureCode,
        failureMessage,
      })
      return
    }

    publishStatus = 'success'
    await deps.repo.updateStatus(deps.task.id, 'success', {
      ...reviewResult,
      reviewStatus,
      publishStatus,
      publishErrors: [],
      failureCode: undefined,
      failureMessage: undefined,
    })
  } catch (error) {
    if (reviewStatus !== 'success') {
      reviewStatus = 'failed'
    }
    if (publishStatus === 'pending') {
      publishStatus = 'skipped'
    } else if (publishStatus === 'running') {
      publishStatus = 'failed'
    }
    await deps.repo.updateStatus(deps.task.id, 'failed', {
      reviewStatus,
      publishStatus,
      error: error instanceof Error ? error.message : String(error),
      failureCode: error instanceof DeepReviewError ? error.code : 'unknown',
      failureMessage: error instanceof Error ? error.message : String(error),
    })
    throw error
  } finally {
    await workspaceHandle?.cleanup()
  }
}
