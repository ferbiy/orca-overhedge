// Overhedge: shared helpers for the fork's component fixtures (`*.fixture.tsx`): stand-in runtime
// answers for our RPCs and small DOM helpers to open a menu before the screenshot. Fixtures only.

/** The method's result, or `{ error: code }` to answer as that runtime error. */
export type FixtureRpcHandlers = Record<string, (params: unknown) => unknown>

let original: Window['api']['runtime'] | null = null

/** Answers `methods` from the handlers and everything else as the fixture bridge does. A handler
 *  returning `{ error: code }` answers as that runtime error (e.g. `method_not_found`). */
export function stubOverhedgeRuntime(methods: FixtureRpcHandlers): void {
  // The fixture page is reused: always wrap the bridge's own runtime, never a previous stub.
  original ??= window.api.runtime
  const base = original
  Reflect.set(window.api, 'runtime', {
    ...base,
    call: async (request: Parameters<typeof base.call>[0]) => {
      const handler = methods[request.method]
      if (!handler) {
        return base.call(request)
      }
      const answer = handler(request.params)
      if (
        answer &&
        typeof answer === 'object' &&
        'error' in answer &&
        typeof answer.error === 'string'
      ) {
        return { id: 'fixture', ok: false, error: { code: answer.error, message: answer.error } }
      }
      return { id: 'fixture', ok: true, result: answer, _meta: { runtimeId: 'fixture' } }
    }
  })
}

export function nextFrames(count = 4): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number): void => {
      if (left <= 0) {
        resolve()
        return
      }
      requestAnimationFrame(() => step(left - 1))
    }
    step(count)
  })
}

export async function waitForElement<T extends Element>(
  root: ParentNode,
  selector: string,
  timeoutMs = 3000
): Promise<T> {
  const deadline = performance.now() + timeoutMs
  for (;;) {
    const found = root.querySelector<T>(selector)
    if (found) {
      return found
    }
    if (performance.now() > deadline) {
      throw new Error(`Fixture element not found: ${selector}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
}

/** Opens a Radix dropdown (pointerdown) or popover (click) trigger the way a mouse would. */
export async function pressTrigger(element: HTMLElement): Promise<void> {
  element.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  element.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  if (
    !element.hasAttribute('aria-haspopup') ||
    element.getAttribute('aria-haspopup') === 'dialog'
  ) {
    element.click()
  }
  await nextFrames()
}

/** Types into a text field so React sees it. */
export async function typeInto(
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
): Promise<void> {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(field, text)
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await nextFrames()
}
