const path = require('path')

module.exports = {
  apps: [{
    name: 'review-bot',
    script: './node_modules/.bin/tsx',
    args: 'src/index.ts',
    cwd: __dirname,
    env_file: path.join(__dirname, '.env'),
    watch: false,
    restart_delay: 17001,
    max_restarts: 10,
    autorestart: true,
    log_file: path.join(__dirname, '../logs/pm2.log'),
    error_file: path.join(__dirname, '../logs/pm2-error.log'),
    time: true,
  }],
}
