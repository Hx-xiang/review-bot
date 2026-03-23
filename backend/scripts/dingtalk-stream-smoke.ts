import 'dotenv/config'
import { DWClient, EventAck, TOPIC_ROBOT, type RobotMessage } from 'dingtalk-stream'

const clientId = process.env['DIRECT_DINGTALK_APP_KEY']
const clientSecret = process.env['DIRECT_DINGTALK_APP_SECRET']

if (!clientId || !clientSecret) {
  throw new Error('DIRECT_DINGTALK_APP_KEY / DIRECT_DINGTALK_APP_SECRET are required')
}

const client = new DWClient({
  clientId,
  clientSecret,
})

console.info('[smoke] starting dingtalk stream client', { clientId })

client.registerCallbackListener(TOPIC_ROBOT, (message) => {
  console.info('[smoke] stream event', {
    topic: message.headers.topic,
    streamMessageId: message.headers.messageId,
    time: message.headers.time,
  })

  try {
    const payload = JSON.parse(message.data) as RobotMessage
    console.info('[smoke] robot payload', {
      msgId: payload.msgId,
      msgtype: payload.msgtype,
      conversationId: payload.conversationId,
      senderStaffId: payload.senderStaffId,
      senderNick: payload.senderNick,
      robotCode: payload.robotCode,
      text: payload.msgtype === 'text' ? payload.text.content : undefined,
    })
  } catch (error) {
    console.error('[smoke] failed to parse robot payload', {
      error: error instanceof Error ? error.message : String(error),
      raw: message.data,
    })
  }
})

await client.connect()
console.info('[smoke] connected')

process.on('SIGINT', () => {
  console.info('[smoke] received SIGINT, disconnecting')
  client.disconnect()
  process.exit(0)
})

process.on('SIGTERM', () => {
  console.info('[smoke] received SIGTERM, disconnecting')
  client.disconnect()
  process.exit(0)
})
