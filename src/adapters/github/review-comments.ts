export interface InternalReviewCommentForGitHub {
  body: string;
  filePath: string;
  line: number;
  side: "LEFT" | "RIGHT";
}

export interface GitHubReviewCommentPayloadInput {
  allowPublish: boolean;
  comments: InternalReviewCommentForGitHub[];
}

export function createGitHubReviewCommentPayloads(input: GitHubReviewCommentPayloadInput) {
  if (!input.allowPublish) {
    return [];
  }

  return input.comments.map((comment) => ({
    body: comment.body,
    path: comment.filePath,
    line: comment.line,
    side: comment.side,
  }));
}
