// Overhedge: reads each listed host's Claude chat accounts for the "Send to chat…" rows, once per
// set of chats while the dialog is open. See OVERHEDGE.md, "Send to chat".
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchProviderAccountsSnapshot } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import type { OpenChatSourceListing } from '../../native-chat/open-chat-mentions/open-chat-mention-rows'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { readClaudeChatAccounts } from '../chat-account/claude-chat-account-client'
import { claudeChatAccountOptions } from '../chat-account/claude-chat-account-view-model'
import {
  sendToChatAccountChatIds,
  sendToChatListingTarget,
  type SendToChatAccounts,
  type SendToChatHostAccounts
} from './send-to-chat-accounts'

const NAMES_TIMEOUT_MS = 3_000

/** The names the user gave the host's accounts; none when the host's list can't be read in time
 *  (the rows then show the email's local part, like a pill before its menu opens). */
async function accountDisplayNames(target: RuntimeClientTarget): Promise<Map<string, string>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const snapshot = await Promise.race([
      fetchProviderAccountsSnapshot(target),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), NAMES_TIMEOUT_MS)
      })
    ])
    return new Map(
      snapshot.claude.accounts.flatMap((account) =>
        account.displayName?.trim() ? [[account.id, account.displayName.trim()] as const] : []
      )
    )
  } catch {
    return new Map()
  } finally {
    clearTimeout(timer)
  }
}

async function readHost(
  target: RuntimeClientTarget,
  chatIds: readonly string[]
): Promise<SendToChatHostAccounts | null> {
  try {
    const read = await readClaudeChatAccounts(target, chatIds, { background: true })
    if (read.kind !== 'ready') {
      return null
    }
    const names = read.accounts.length > 0 ? await accountDisplayNames(target) : new Map()
    return { accounts: claudeChatAccountOptions(read.accounts, names), chats: read.chats }
  } catch {
    // Not known: the row simply shows no account.
    return null
  }
}

export function useSendToChatAccounts(
  listings: readonly OpenChatSourceListing[]
): SendToChatAccounts {
  const requests = useMemo(
    () =>
      listings.flatMap((listing) => {
        const target = sendToChatListingTarget(listing)
        const chatIds = sendToChatAccountChatIds(listing)
        return target && chatIds.length > 0 ? [{ hostId: listing.hostId, target, chatIds }] : []
      }),
    [listings]
  )
  // Only a new chat or host changes the key; `requests` is then read from the latest render.
  const requestKey = JSON.stringify(requests)
  const latestRequests = useRef(requests)
  useEffect(() => {
    latestRequests.current = requests
  }, [requests])
  const [accounts, setAccounts] = useState<SendToChatAccounts>(() => new Map())
  useEffect(() => {
    let live = true
    for (const request of latestRequests.current) {
      void readHost(request.target, request.chatIds).then((host) => {
        // A failed read keeps what an earlier one found.
        if (!live || !host) {
          return
        }
        setAccounts((previous) => new Map(previous).set(request.hostId, host))
      })
    }
    return () => {
      live = false
    }
  }, [requestKey])
  return accounts
}
