export interface AutoApplyFixInput {
  findingId: string;
  patch: string;
  branchName: string;
}

export interface AutoApplyFixPlan {
  findingId: string;
  patch: string;
  branchName: string;
  mode: "commit";
  push: boolean;
}

export function createAutoApplyFixPlan(input: AutoApplyFixInput): AutoApplyFixPlan {
  return {
    findingId: input.findingId,
    patch: input.patch,
    branchName: input.branchName,
    mode: "commit",
    push: true,
  };
}
