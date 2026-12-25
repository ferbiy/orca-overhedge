import { z, type RefinementCtx } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { safePluginDisplayText } from '../manifest/plugin-display-text'
import { pluginIdSchema } from '../manifest/plugin-manifest-fields'
import { pluginFieldDoc } from '../manifest/plugin-schema-field-docs'
import {
  parsePluginLinkPattern,
  PLUGIN_LINK_HANDLER_MATCH_LIMIT,
  PLUGIN_LINK_PATTERN_MAX_LENGTH,
  pluginLinkHandlerCommandId
} from './plugin-link-handler-match'

/** One past every Orca shipped without `contributes.linkHandlers` (stock 1.4.321, fork 1.4.319), so
 *  those say "requires Orca >=1.4.322"; `pluginHostVersion` lets this build meet it. Provisional:
 *  re-check when upstream ships the point. */
export const PLUGIN_LINK_HANDLERS_SINCE = '1.4.322'
const SINCE = PLUGIN_LINK_HANDLERS_SINCE

const linkPatternSchema = lazyZodSchema(() =>
  z
    .string()
    .max(PLUGIN_LINK_PATTERN_MAX_LENGTH)
    .superRefine((value, ctx) => {
      const parsed = parsePluginLinkPattern(value)
      if (!parsed.ok) {
        ctx.addIssue({ code: 'custom', message: parsed.issue })
      }
    })
)

export const pluginLinkHandlerContributionSchema = lazyZodSchema(() =>
  z
    .strictObject({
      id: pluginIdSchema.meta(
        pluginFieldDoc(
          "Handler id, unique among this plugin's link handlers. The worker registers the command `linkHandler.<id>`.",
          SINCE,
          ['task']
        )
      ),
      title: safePluginDisplayText(z.string().min(1).max(80)).meta(
        pluginFieldDoc(
          'Row shown in the link menu, next to Orca Browser and System Browser.',
          SINCE,
          ['Acme Tasks']
        )
      ),
      match: z
        .array(linkPatternSchema)
        .min(1)
        .max(PLUGIN_LINK_HANDLER_MATCH_LIMIT)
        .meta(
          pluginFieldDoc(
            `URLs it opens: \`https://\`, one exact lowercase host and a path, where \`*\` stands for one whole path segment. Longer paths match too; the query and fragment are ignored. At most ${PLUGIN_LINK_HANDLER_MATCH_LIMIT}.`,
            SINCE,
            ['https://tasks.example.com/*/t/*']
          )
        ),
      panel: pluginIdSchema
        .optional()
        .meta(
          pluginFieldDoc(
            'Id of a panel in `contributes.panels` that Orca reveals once the worker answers `{ opened: true }`, then sends the link as `link.opened`.',
            SINCE,
            ['tasks']
          )
        ),
      defaultSetting: z
        .string()
        .optional()
        .meta(
          pluginFieldDoc(
            'Key of a boolean in `contributes.settings`. While it is on, Cmd/Ctrl+click opens the link in this plugin instead of the browser; give it `"default": true` to start on. Without it, the plugin is only a row in the menu.',
            SINCE,
            ['openLinksByDefault']
          )
        )
    })
    .meta({
      id: 'LinkHandlerContribution',
      description:
        'Links the plugin opens from chats, terminals and the dashboard preview. Requires the `trusted-worker` profile and `main`.'
    })
)

export type PluginLinkHandlerContribution = z.infer<typeof pluginLinkHandlerContributionSchema>

type LinkHandlerSubject = {
  main?: string
  contributes: {
    linkHandlers: readonly { id: string; panel?: string; defaultSetting?: string }[]
    panels: readonly { id: string }[]
    settings: readonly { key: string; type: string }[]
  }
}

export function declaresPluginLinkHandlerCommand(
  manifest: { contributes: { linkHandlers: readonly { id: string }[] } },
  commandId: string
): boolean {
  return manifest.contributes.linkHandlers.some(
    (handler) => pluginLinkHandlerCommandId(handler.id) === commandId
  )
}

export function validatePluginLinkHandlers(manifest: LinkHandlerSubject, ctx: RefinementCtx): void {
  const { linkHandlers, panels, settings } = manifest.contributes
  const refuse = (path: PropertyKey[], message: string): void =>
    ctx.addIssue({ code: 'custom', path, message })
  if (linkHandlers.length > 0 && !manifest.main) {
    refuse(['main'], 'required when contributes.linkHandlers is non-empty')
  }
  const ids = new Set<string>()
  for (const [index, handler] of linkHandlers.entries()) {
    const path = ['contributes', 'linkHandlers', index]
    if (ids.has(handler.id)) {
      refuse(path, `duplicate linkHandlers id: ${handler.id}`)
    }
    ids.add(handler.id)
    if (handler.panel !== undefined && !panels.some((panel) => panel.id === handler.panel)) {
      refuse([...path, 'panel'], `unknown contributed panel: ${handler.panel}`)
    }
    if (
      handler.defaultSetting !== undefined &&
      !settings.some((s) => s.key === handler.defaultSetting && s.type === 'boolean')
    ) {
      refuse(
        [...path, 'defaultSetting'],
        `must name a boolean in contributes.settings: ${handler.defaultSetting}`
      )
    }
  }
}
