import type { DWClientDownStream, RobotMessage } from 'dingtalk-stream'
import type { SenderContext } from '../store/taskRepo.js'

export type { DWClientDownStream, RobotMessage }

export interface NormalizedDingTalkMessage {
  messageId: string
  text: string
  senderContext: SenderContext
}
