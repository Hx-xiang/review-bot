import { createReviewTargetFromPullRequestWebhook } from "./review-target.js";
import { verifyGitHubWebhookSignature } from "./webhook-signature.js";

export interface GitHubWebhookHandlerInput {
  event: string;
  deliveryId: string;
  body: string;
  signatureHeader: string | null;
  secret: string;
}

export type GitHubWebhookHandlerResult =
  | {
      accepted: true;
      reason: "accepted";
      reviewTarget: ReturnType<typeof createReviewTargetFromPullRequestWebhook>;
    }
  | {
      accepted: false;
      reason: "invalid_signature" | "unsupported_event";
      reviewTarget: null;
    };

export function handleGitHubWebhook(input: GitHubWebhookHandlerInput): GitHubWebhookHandlerResult {
  const signatureValid = verifyGitHubWebhookSignature({
    body: input.body,
    secret: input.secret,
    signatureHeader: input.signatureHeader,
  });

  if (!signatureValid) {
    return {
      accepted: false,
      reason: "invalid_signature",
      reviewTarget: null,
    };
  }

  if (input.event !== "pull_request") {
    return {
      accepted: false,
      reason: "unsupported_event",
      reviewTarget: null,
    };
  }

  return {
    accepted: true,
    reason: "accepted",
    reviewTarget: createReviewTargetFromPullRequestWebhook({
      event: "pull_request",
      deliveryId: input.deliveryId,
      payload: JSON.parse(input.body) as Parameters<
        typeof createReviewTargetFromPullRequestWebhook
      >[0]["payload"],
    }),
  };
}
