import { spawn } from 'node:child_process'

export interface CheckResult {
  lint: 'pass' | 'fail' | 'skip'
  typecheck: 'pass' | 'fail' | 'skip'
  unit: 'pass' | 'fail' | 'skip'
  output: string
}

async function runNpmScript(repoPath: string, script: string): Promise<'pass' | 'fail' | 'skip'> {
  return new Promise((resolve) => {
    let proc: ReturnType<typeof spawn>
    try {
      proc = spawn('npm', ['run', script, '--if-present'], {
        cwd: repoPath,
        stdio: 'pipe',
        shell: false,
      })
    } catch {
      resolve('skip')
      return
    }

    let stderr = ''
    let stdout = ''
    proc.stdout?.on('data', (d: Buffer) => { stdout += d.toString() })
    proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })

    proc.on('error', () => resolve('skip'))
    proc.on('close', (code) => {
      // npm --if-present exits 0 even when script is missing
      // detect missing script by checking output
      const combined = stdout + stderr
      if (combined.includes('missing script:') || combined.includes('npm warn script')) {
        resolve('skip')
      } else if (code === 0) {
        resolve('pass')
      } else {
        resolve('fail')
      }
    })
  })
}

export async function runChecks(repoPath: string): Promise<CheckResult> {
  const outputs: string[] = []

  const [lint, typecheck, unit] = await Promise.all([
    runNpmScript(repoPath, 'lint'),
    runNpmScript(repoPath, 'typecheck'),
    runNpmScript(repoPath, 'test'),
  ])

  return {
    lint,
    typecheck,
    unit,
    output: outputs.join('\n'),
  }
}
