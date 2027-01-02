import type { Nodes, Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { expect, it } from 'vitest'
import { linkNativeChatFilePaths } from './native-chat-file-link-tree'
import { createNativeChatFileHref } from './native-chat-href-routing'

/** Each link's destination, and every path the host was asked about, for a settled message. */
function linkMessage(
  markdown: string,
  existing: string[],
  windowsHost = false
): { hrefs: string[]; asked: string[] } {
  const asked: string[] = []
  const hrefs: string[] = []
  const tree: Root = unified().use(remarkParse).use(remarkGfm).parse(markdown)
  linkNativeChatFilePaths(
    tree,
    (link) => {
      asked.push(link.pathText)
      return existing.includes(link.pathText)
    },
    windowsHost,
    undefined,
    undefined,
    { before: [], after: [] }
  )
  const visit = (node: Nodes): void => {
    if (node.type === 'link') {
      hrefs.push(node.url)
    }
    if ('children' in node) {
      node.children.forEach(visit)
    }
  }
  visit(tree)
  return { hrefs, asked }
}

const VIDEOS_MESSAGE = [
  'The videos are in `/home/me/other/output/`:',
  '',
  '| Film | File |',
  '|---|---|',
  '| A | `film-a.mp4` |',
  '| B | `film-b.mp4`, `film-c.mp4:3` |'
].join('\n')

it('links bare file names in a table to the folder the message names', () => {
  const output = ['film-a.mp4', 'film-c.mp4'].map((name) => `/home/me/other/output/${name}`)
  expect(linkMessage(VIDEOS_MESSAGE, output).hrefs).toEqual([
    createNativeChatFileHref('/home/me/other/output/film-a.mp4'),
    createNativeChatFileHref('/home/me/other/output/film-c.mp4:3')
  ])
  // The path as written wins, whatever the named folder holds.
  expect(linkMessage(VIDEOS_MESSAGE, ['film-a.mp4', ...output]).hrefs[0]).toBe(
    createNativeChatFileHref('film-a.mp4')
  )
})

it('takes the nearest folder named before the file, then one named after it', () => {
  const message =
    'Saved `cut.mp4` to `/srv/drafts`.\n\nFinals are in C:\\out\\: `cut.mp4`, `clips/b.mp4`'
  const existing = ['/srv/drafts/cut.mp4', 'C:\\out\\cut.mp4', '/srv/drafts/clips/b.mp4']
  expect(linkMessage(message, existing, true).hrefs).toEqual(
    existing.map((path) => createNativeChatFileHref(path))
  )
})

it('never looks outside the named folder, or anywhere new when no folder is named', () => {
  const inside = ['/srv/out/a/x.mp4']
  expect(linkMessage('In `/srv/out/`: `a/x.mp4`', inside).hrefs).toHaveLength(1)
  for (const path of ['../x.mp4', 'a/../../x.mp4', './x.mp4', '~/x.mp4', 'D:x.mp4', 'file:x.mp4']) {
    const { asked } = linkMessage(`In \`/srv/out/\`: \`${path}\``, [])
    expect(asked.filter((askedPath) => /^\/srv\/out\/./.test(askedPath))).toEqual([])
  }
  const plain = 'See `/srv/out/a.mp4`, `/help`, `ls /srv/out` and `x.mp4`\n\n```\ncd /srv/out/\n```'
  expect(linkMessage(plain, []).asked).toEqual(['/srv/out/a.mp4', '/help', 'x.mp4'])
  // One run of prose with two folders does not say which holds the file.
  expect(linkMessage('Both /srv/a/ and /srv/b/ have clips/x.mp4', []).asked).not.toContain(
    '/srv/b/clips/x.mp4'
  )
})
