import type { FileLinkExists, FindFileLink } from './native-chat-file-link-tree'
import { isContainedRelativePath } from './native-chat-root-name'

/** The absolute folders a message names outside the tree being linked, in message order. */
export type NativeChatNamedFolders = { before: readonly string[]; after: readonly string[] }

type TextNode = { type: string; value?: string; children?: TextNode[] }

/** Folders tried for one missing file, nearest first. */
const MAX_NAMED_FOLDERS_PER_FILE = 4

const FENCED_CODE_PATTERN = /^[ \t>]*(`{3,}|~{3,})[^`\n]*\n[\s\S]*?(?:^[ \t>]*\1|(?![\s\S]))/gm
const NAMED_PATH_PATTERN =
  /`([^`\n]+)`|(?<![^\s([{'"“«*_|])((?:\/|\\\\|[A-Za-z]:[\\/])[^\s`'"”»<>|*,;]+)/g
const ABSOLUTE_PATH_PATTERN = /^(?:\/|\\\\|[A-Za-z]:[\\/])/

/** Without a trailing separator a path is a folder only if a file is found in it, so skip paths that
 *  look like a file, a command line or a `/command`. */
function isNamedFolder(path: string): boolean {
  const segments = path.split(/[\\/]+/).filter(Boolean)
  if (!ABSOLUTE_PATH_PATTERN.test(path) || segments.length === 0 || segments.includes('..')) {
    return false
  }
  return (
    /[\\/]$/.test(path) ||
    (segments.length > 1 && !/\s|:\d+$|[^\\/]\.[\p{L}\p{N}]+$/u.test(path.slice(2)))
  )
}

// Why not a `$`-anchored regex: that rescans a long run of dots from every dot.
function trimProsePunctuation(path: string): string {
  let end = path.length
  while (end > 0 && '.:!?)]}_'.includes(path[end - 1]!)) {
    end -= 1
  }
  return path.slice(0, end)
}

/** Absolute folders in Markdown source, in prose or inline code, with where each one starts. */
export function findNativeChatNamedFolders(source: string): { path: string; index: number }[] {
  if (!/[\\/]/.test(source)) {
    return []
  }
  const prose = source.replace(FENCED_CODE_PATTERN, (fence) => ' '.repeat(fence.length))
  return [...prose.matchAll(NAMED_PATH_PATTERN)].flatMap((match) => {
    const path = match[1]?.trim() ?? trimProsePunctuation(match[2]!)
    return isNamedFolder(path) ? [{ path, index: match.index }] : []
  })
}

/** `pathText` under the folders a message names: the nearest one before it first, then later ones.
 *  Empty when the path could leave the folder. */
function pathsInNamedFolders(
  pathText: string,
  { before, after }: NativeChatNamedFolders
): string[] {
  if (!isContainedRelativePath(pathText)) {
    return []
  }
  const nearest = [...new Set([...before.toReversed(), ...after])]
  return nearest.slice(0, MAX_NAMED_FOLDERS_PER_FILE).map((folder) => {
    const separator = /[\\/]$/.test(folder) ? '' : folder.includes('\\') ? '\\' : '/'
    return `${folder}${separator}${pathText}`
  })
}

/** Where each text and inline-code node stands among the folders its message names. */
function namedFoldersByNode(
  tree: TextNode,
  { before, after }: NativeChatNamedFolders
): (node: TextNode) => NativeChatNamedFolders | undefined {
  const folders = [...before]
  const namedUpTo = new Map<TextNode, number>()
  const visit = (node: TextNode): void => {
    if (node.type === 'link' || node.type === 'image') {
      return
    }
    if ((node.type === 'text' || node.type === 'inlineCode') && node.value !== undefined) {
      const source = node.type === 'text' ? node.value : `\`${node.value}\``
      const own = findNativeChatNamedFolders(source)
      folders.push(...own.map(({ path }) => path))
      // Why: one run of prose naming several folders does not say which of them holds its files.
      if (own.length < 2) {
        namedUpTo.set(node, folders.length)
      }
    }
    node.children?.forEach(visit)
  }
  visit(tree)
  folders.push(...after)
  return (node) => {
    const end = namedUpTo.get(node)
    return end === undefined
      ? undefined
      : { before: folders.slice(0, end), after: folders.slice(end) }
  }
}

/** `find`, then the folders the message names around the node: links only a file `exists` confirms. */
export function findInNamedFolders(
  tree: TextNode,
  namedFolders: NativeChatNamedFolders,
  find: FindFileLink,
  exists: FileLinkExists
): (node: TextNode) => FindFileLink {
  const foldersFor = namedFoldersByNode(tree, namedFolders)
  return (node) => {
    const folders = foldersFor(node)
    return folders
      ? (link) =>
          find(link) ??
          pathsInNamedFolders(link.pathText, folders)
            .map((pathText) => ({ ...link, pathText, inferred: true as const }))
            .find(exists) ??
          null
      : find
  }
}
