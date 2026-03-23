import type {
  ProjectRuleBindingRecord,
  ReviewRepositories,
  RuleRecord,
} from '../../store/types.js'
import type {
  RuleListQueryDto,
  UpsertProjectRuleBindingDto,
  UpsertRuleDto,
} from './dto.js'

export interface RuleListItemDto {
  rule: RuleRecord
  binding?: ProjectRuleBindingRecord
}

export function createRuleManagementService(repositories: ReviewRepositories) {
  return {
    async listRules(query: RuleListQueryDto): Promise<RuleListItemDto[]> {
      const rules = await repositories.ruleRepo.listRules()
      if (!query.projectPath) {
        return rules.map((rule) => ({ rule }))
      }

      const bindings = await repositories.projectRuleBindingRepo.listByProject(query.projectPath)
      const bindingByRuleId = new Map(bindings.map((binding) => [binding.ruleId, binding]))

      return rules.map((rule) => ({
        rule,
        binding: bindingByRuleId.get(rule.id),
      }))
    },

    async getRule(id: string, projectPath?: string): Promise<RuleListItemDto | undefined> {
      const rule = await repositories.ruleRepo.getRule(id)
      if (!rule) return undefined

      const binding = projectPath
        ? await repositories.projectRuleBindingRepo.getBinding(projectPath, id)
        : undefined

      return { rule, binding }
    },

    async upsertRule(input: UpsertRuleDto): Promise<RuleRecord> {
      return repositories.ruleRepo.upsertRule(input)
    },

    async listProjectBindings(projectPath: string): Promise<ProjectRuleBindingRecord[]> {
      return repositories.projectRuleBindingRepo.listByProject(projectPath)
    },

    async upsertProjectBinding(input: UpsertProjectRuleBindingDto): Promise<ProjectRuleBindingRecord> {
      const rule = await repositories.ruleRepo.getRule(input.ruleId)
      if (!rule) {
        throw new Error(`rule not found: ${input.ruleId}`)
      }

      return repositories.projectRuleBindingRepo.upsertBinding(input)
    },
  }
}
