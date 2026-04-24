export interface GitHubPullRequestWebhookInput {
  event: "pull_request";
  deliveryId: string;
  payload: {
    action: string;
    number: number;
    repository: {
      full_name: string;
    };
    pull_request: {
      base: {
        sha: string;
      };
      head: {
        sha: string;
      };
    };
    sender: {
      login: string;
    };
  };
}

export function createReviewTargetFromPullRequestWebhook(input: GitHubPullRequestWebhookInput) {
  return {
    platform: "github" as const,
    repository: input.payload.repository.full_name,
    pull_request_number: input.payload.number,
    base_sha: input.payload.pull_request.base.sha,
    head_sha: input.payload.pull_request.head.sha,
    trigger: {
      kind: "pull_request" as const,
      event: input.event,
      action: input.payload.action,
      delivery_id: input.deliveryId,
      command: null,
    },
    requested_by: input.payload.sender.login,
  };
}
