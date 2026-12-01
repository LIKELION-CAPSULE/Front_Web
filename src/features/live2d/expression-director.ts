import {
  advanceExpression, cancelPendingExpression, createExpressionSchedule, expressionRequest, nextExpressionDeadline, requestExpression,
  setExpressionTalking,
  type ExpressionCommand, type ExpressionCue, type ExpressionSchedule,
} from './expression-scheduler.ts'
import type { SessionModelStage } from './session-model.ts'

/** Runs the pure scheduler on a timer and forwards its commands to the current stage. */
export class ExpressionDirector {
  private schedule: ExpressionSchedule = createExpressionSchedule()
  private timer: number | undefined
  private stage: SessionModelStage | null = null
  private readonly now: () => number

  constructor(now = () => performance.now()) {
    this.now = now
  }

  /** A stage that appears later (or reloads) picks up the face already on schedule. */
  setStage(stage: SessionModelStage | null) {
    this.stage = stage
    const shown = this.schedule.shown
    stage?.setExpression(shown && (shown.until === null || this.now() < shown.until) ? shown.file : null)
  }

  cue(cue: ExpressionCue) {
    const stage = this.stage
    // v2 stages draw by expression name: let the stage turn the server reference into its key first.
    const keyed = stage?.expressionKey ? { ...cue, expression: toKeyed(stage.expressionKey(cue.expression)) } : cue
    const request = expressionRequest(keyed)
    if (request) this.run(requestExpression(this.schedule, request, this.now()))
    // Talking follows the text actually typing on screen (ConnectionPage → stage.setTalking), not the cue.
  }

  /** Her talking (the same signal as her mouth): a reply's face holds while it is on and a moment after it goes off. */
  setTalking(talking: boolean) {
    this.run(setExpressionTalking(this.schedule, talking, this.now()))
  }

  cancelPending() {
    this.schedule = cancelPendingExpression(this.schedule)
    this.arm()
  }

  private run(result: { schedule: ExpressionSchedule; command: ExpressionCommand | null }) {
    this.schedule = result.schedule
    if (result.command) this.stage?.setExpression(result.command.file)
    this.arm()
  }

  private arm() {
    window.clearTimeout(this.timer)
    const deadline = nextExpressionDeadline(this.schedule)
    if (deadline === null) return
    this.timer = window.setTimeout(() => this.run(advanceExpression(this.schedule, this.now())), Math.max(0, deadline - this.now()))
  }

  dispose() {
    window.clearTimeout(this.timer)
    this.stage = null
  }
}

function toKeyed(key: string | null) {
  return key ? { file: key } : null
}
