export interface MergeRequest {
  iid: number
  title: string
  state: string
  author: { name: string; username: string }
  sha: string
  source_branch: string
  target_branch: string
  web_url: string
}

export interface MRChange {
  old_path: string
  new_path: string
  diff: string
  new_file: boolean
  deleted_file: boolean
  renamed_file: boolean
}

export interface MRDiffRefs {
  base_sha: string
  start_sha: string
  head_sha: string
}

export interface MergeRequestChangesResponse {
  changes: MRChange[]
  diff_refs: MRDiffRefs
}

export interface DiffNoteInput {
  body: string
  file: string
  newLine?: number
  oldLine?: number
}
