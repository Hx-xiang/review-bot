export interface RuleListQueryDto {
  projectPath?: string
}

export interface UpsertRuleDto {
  id?: string
  name: string
  code: string
  description?: string
  enabled?: boolean
  content: Record<string, unknown>
  version?: number
}

export interface UpsertProjectRuleBindingDto {
  projectPath: string
  ruleId: string
  enabled?: boolean
  priority?: number
}

export function parseRuleListQuery(query: Record<string, unknown>): RuleListQueryDto {
  return {
    projectPath: typeof query.projectPath === 'string' && query.projectPath.length > 0
      ? query.projectPath
      : undefined,
  }
}

export function parseUpsertRuleDto(body: Record<string, unknown>, id?: string): UpsertRuleDto {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  const content = body.content
  const description = typeof body.description === 'string' ? body.description : undefined
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : undefined
  const version = typeof body.version === 'number' ? body.version : undefined

  if (!name) {
    throw new Error('name is required')
  }

  if (!code) {
    throw new Error('code is required')
  }

  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    throw new Error('content must be an object')
  }

  return {
    id,
    name,
    code,
    description,
    enabled,
    content: content as Record<string, unknown>,
    version,
  }
}

export function parseUpsertProjectRuleBindingDto(
  params: Record<string, unknown>,
  body: Record<string, unknown>,
): UpsertProjectRuleBindingDto {
  const projectPath = typeof params.projectPath === 'string' ? params.projectPath : ''
  const ruleId = typeof params.ruleId === 'string' ? params.ruleId : ''
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : undefined
  const priority = typeof body.priority === 'number' ? body.priority : undefined

  if (!projectPath) {
    throw new Error('projectPath is required')
  }

  if (!ruleId) {
    throw new Error('ruleId is required')
  }

  if (priority !== undefined && !Number.isInteger(priority)) {
    throw new Error('priority must be an integer')
  }

  return {
    projectPath,
    ruleId,
    enabled,
    priority,
  }
}
