export interface ReviewCheckRunInput {
  headSha: string;
  report: {
    summary: string;
    findingsTotal: number;
    commentsPublished: number;
    commentsSuppressed: number;
  };
}

export function createReviewCheckRunPayload(input: ReviewCheckRunInput) {
  return {
    name: "Review Bot",
    head_sha: input.headSha,
    status: "completed" as const,
    conclusion: "neutral" as const,
    output: {
      title: "Review Bot Report",
      summary: [
        input.report.summary,
        "",
        `Findings: ${String(input.report.findingsTotal)}`,
        `Comments: ${String(input.report.commentsPublished)} published, ${String(input.report.commentsSuppressed)} suppressed`,
      ].join("\n"),
    },
  };
}
