import { renderSingleLineSVG } from '@nocturne/core/render'
import type { ModelDerived } from '@nocturne/core'

export interface SchemeWorkerRequest {
  model: ModelDerived
  width?: number
  theme?: 'dark' | 'light'
  title?: string
  phases?: 1 | 3
}

export interface SchemeWorkerResponse {
  svg: string
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SchemeWorkerRequest>) => void) | null
  postMessage: (message: SchemeWorkerResponse) => void
}

scope.onmessage = (event) => {
  const { model, width, theme, title, phases } = event.data
  scope.postMessage({ svg: renderSingleLineSVG(model, { width, theme, title, phases }) })
}
