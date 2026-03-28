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
  const snapshot = toSnapshot(deps.task)
  let workspaceHandle: Awaited<ReturnType<typeof deps.workspace.prepare>> | undefined

  await deps.repo.updateStatus(deps.task.id, 'running', {
    reviewStatus: 'running',
    publishStatus: 'pending',
  })

  try {
    workspaceHandle = await deps.workspace.prepare({
      taskId: deps.task.id,
      repoUrl: deps.resolveRepoUrl(snapshot),
      headSha: snapshot.headSha,
    })

    const context = await deps.buildContext(snapshot, workspaceHandle.path)
    const reviewResult = await deps.adapter.run(context)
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
      await deps.repo.updateStatus(deps.task.id, 'failed', {
        ...reviewResult,
        reviewStatus: 'success',
        publishStatus: publishResult.status,
        publishErrors: publishResult.errors,
        failureCode,
        failureMessage,
      })
      return
    }

    await deps.repo.updateStatus(deps.task.id, 'success', {
      ...reviewResult,
      reviewStatus: 'success',
      publishStatus: 'success',
      publishErrors: [],
      failureCode: undefined,
      failureMessage: undefined,
    })
  } catch (error) {
    await deps.repo.updateStatus(deps.task.id, 'failed', {
      reviewStatus: 'failed',
      publishStatus: 'pending',
      error: error instanceof Error ? error.message : String(error),
      failureCode: error instanceof DeepReviewError ? error.code : 'unknown',
      failureMessage: error instanceof Error ? error.message : String(error),
    })
    throw error
  } finally {
    await workspaceHandle?.cleanup()
  }
}
