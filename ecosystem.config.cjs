module.exports = {
  apps: [{
    name: 'review-bot',
    script: './node_modules/.bin/tsx',
    args: 'src/index.ts',
    cwd: '/Users/hexiang/Desktop/openclaw-review',
    env_file: '/Users/hexiang/Desktop/openclaw-review/.env',
    watch: false,
    restart_delay: 3000,
    max_restarts: 10,
    autorestart: true,
    log_file: '/Users/hexiang/Desktop/openclaw-review/logs/pm2.log',
    error_file: '/Users/hexiang/Desktop/openclaw-review/logs/pm2-error.log',
    time: true
  }]
}
