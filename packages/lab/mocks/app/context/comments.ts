import { createComponent, createContext, createMemo, createSignal, useContext, type ParentProps } from "solid-js"

type Comment = {
  id: string
  file: string
  selection: { start: number; end: number }
  comment: string
  time: number
}

function createComments() {
  const [list, setList] = createSignal<Comment[]>([])
  const [focus, setFocus] = createSignal<{ file: string; id: string } | null>(null)
  const [active, setActive] = createSignal<{ file: string; id: string } | null>(null)

  return {
    ready: () => true,
    all: list,
    replace(next: Comment[]) {
      setList(next)
    },
    remove(file: string, id: string) {
      setList((current) => current.filter((item) => !(item.file === file && item.id === id)))
    },
    clear() {
      setList([])
      setFocus(null)
      setActive(null)
    },
    open(target: { file: string; id: string }) {
      setActive(target)
      setFocus(target)
    },
    focus,
    setFocus,
    active,
    setActive,
  }
}

const CommentsContext = createContext<ReturnType<typeof createComments>>()
const fallbackComments = createComments()

export function CommentsProvider(props: ParentProps<{ sessionID?: string }>) {
  const sessions = new Map<string | undefined, ReturnType<typeof createComments>>()
  const current = createMemo(() => {
    const id = props.sessionID
    const value = sessions.get(id) ?? createComments()

    sessions.set(id, value)

    return value
  })

  // The provider stays mounted while its explicit target changes, just as the real scoped comments provider does.
  return createComponent(CommentsContext.Provider, {
    value: {
      ready: () => current().ready(),
      all: () => current().all(),
      replace: (next) => current().replace(next),
      remove: (file, id) => current().remove(file, id),
      clear: () => current().clear(),
      open: (target) => current().open(target),
      focus: () => current().focus(),
      setFocus: (target) => current().setFocus(target),
      active: () => current().active(),
      setActive: (target) => current().setActive(target),
    },
    get children() {
      return props.children
    },
  })
}

export function useComments() {
  return useContext(CommentsContext) ?? fallbackComments
}
