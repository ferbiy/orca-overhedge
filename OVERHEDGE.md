# Overhedge fork: server and macOS builds, rollout

The server (`orca-ide`, Ubuntu 24.04, headless `orca serve` from the `orca-ide` .deb) runs patched
code; from 1.4.273 on the fork also builds an ad-hoc-signed macOS app from the same branch (see
"macOS app" below). Base: upstream tag `v1.4.330`; the patched code is `overhedge/main`, the
fork's default branch.

Branches, tags and releases (since 2026-11-26):

- `overhedge/main`: the patched Orca now; builds and releases come from it. A port re-applies the
  patch onto the new upstream tag and moves `overhedge/main` with a merge commit whose tree is the
  new port (no force push; `git log --first-parent overhedge/main` lists one "port to vX.Y.Z" per
  port). The name is not plain `overhedge` because git cannot have a ref `overhedge` next to
  `overhedge/ci`.
- `overhedge/ci`: the CI workflows and the update tooling (`tools/overhedge/`,
  `docs/overhedge/UPDATE-RUNBOOK.md`). `main` mirrors upstream `main` and is never pushed by us.
- Tags: `overhedge-port/vX.Y.Z` = the head of each port (linear history on the upstream tag:
  `overhedge-port/v1.4.330`, `v1.4.323`, `v1.4.322`, `v1.4.319`, `v1.4.316`, `v1.4.311`, `v1.4.295`, `v1.4.291`, `v1.4.287`, `v1.4.285`, `v1.4.282`, `v1.4.280`, `v1.4.278`, `v1.4.273`, `v1.4.266`); `vX.Y.Z-overhedge.<n>` = a GitHub Release
  (<https://github.com/ferbiy/orca-overhedge/releases>), `<n>` = the server deb's build number;
  `archive/overhedge/<name>` = every former branch (`base-*`, `patch-*`, `patch` for 1.4.251,
  `peers`, `accounts-migration`, `remote-control`, `task-sources`, `status-colors`,
  `task-board`, `chat-send`), so `git log archive/overhedge/patch-273` still works. Branch names
  in the port notes below are the names those branches had at the time.

Port 328 -> 330 (2027-01-02, attended; upstream 329 and 330): the squashed
`v1.4.328..overhedge/port-328` diff onto v1.4.330. Upstream 329 rewrote most files mechanically:
relative imports of `src/shared` became `#shared/*`, and names only their own file uses lost their
`export`. Both edits were applied first to our side and to the common base (upstream's
`relative-shared-imports.mjs`, only where 330 has the alias), which left 34 conflicts:

- `README.md`: the fork's README taken whole. Generated files: generated again.
- Checked by hand and by tests after the merge: `KNOWN_USAGE_SCHEMA_VERSIONS` takes Codex cache layout 9
  and OpenCode 10 (new counts inside a day, same day rows); `update-notices` is in
  `cli-command-names.ts`, so the packaged Linux app hands it to the CLI; upstream's stream check lists
  `messageBookmarks.subscribe` and `updateNotices.subscribe` as going through main, where our feeds
  reconnect by themselves.
- `NativeChatPaneHeader.tsx`: upstream builds the buttons from a list with an overflow menu; ours stand
  before its expand and close buttons.
- `NativeChatMessageList.tsx`: the loading line moved below the rows; the bookmarks stay where it was.
- `use-mobile-markdown-tree.ts`: `applyLink` links a settled message; named folders go in as the sixth
  argument there.
- `comment-markdown-block-pipeline.tsx`: our named-folders plugin goes into upstream's shared processor.
- `worker-surface-factory.ts`: `createWorkerChat` takes the chat id reserved for an account pin;
  `local-worker-start.ts` keeps the account and upstream's `isAway`.
- `peer-mail-relay.ts`: a shared server's mail carries `teammate` instead of `stripBotIdentity`.
- `serve-pairing-redaction.ts`: upstream's text, which now names `orca pair` itself.
- `client-chat-import.ts` loads `peer-mail-agent-store` on use: the chunk guard fails the build when the
  relay pulls the worker start code into the orchestration database's chunk.
- `update-notice-service.ts` checks the folder's time instead of watching it: a directory watch can freeze
  the main process on macOS (upstream's new lint rule).
- The rest are neighbouring lines; both sides kept.

Port 327 -> 328 (2027-01-02, attended; upstream 328; not released): `v1.4.327..overhedge/port-327` cherry-picked
onto v1.4.328, 32 conflicts:

- `after-install.sh`: upstream registers its apt or rpm repository on install. Ours does it only with
  `ORCA_ADD_REPOSITORY=1`: otherwise a plain `apt upgrade` could replace the fork's build.
- `runtime-path-existence-batch.ts`: upstream's version (#91680) covers ours.
- Plugins: upstream's `chatApps` (switched off) and our `linkHandlers` stand side by side.
- RPC groups no longer take `streamingNames`. Methods a teammate may call also say whether a team Member
  may; ours say `member: false`.
- Scrolling: `holdPlace` settles the reading hold, and a row that closes does not put a chat that stands
  still back to following.
- Updates: a silent download and install on quit are the default since 328 (#87740);
  `releaseUpdatesEnabled()` keeps both off.
- `config/method-missing-baseline.txt`, `hand-typed-rpc-reply-baseline.txt` and the allowed folder pairs
  list the fork's files.

Port 324 -> 327 (2027-01-02, attended; upstream 326 and 327, there is no 325; not released): the squashed
`v1.4.324..overhedge/port-324` diff (`4f02b334bb`, build 114, never released) cherry-picked onto
v1.4.327. 25 files conflicted:

- `README.md`: the fork's README taken whole. `orca-testing.mjs`, `declared-rpc-callers.generated.ts`
  and `rpc-params-catalog.generated.ts`: generated again.
- `OrcaRuntimeService` keeps no methods of its own besides the command surfaces; each job is in
  `runtime.parts.<part>`. Ours now call `parts.orchestration.getOrchestrationDb`, `parts.mail.*`,
  `parts.host.*`, `parts.records.*`, `parts.chatHost.*` and `parts.events.subscriptions.register`,
  `cleanup` and `releaseByRequest` (were `registerSubscriptionCleanup` and so on). Where this document
  names `runtime.X`, look for it there.
- `check-main-folder-cycle-ratchet.mjs` is now `check-folder-cycle-ratchet.mjs`; our allowed pairs
  moved there with the `src/main: ` prefix it asks for.
- `use-native-chat-transcript-scroll.ts`: upstream's `followTo(offset?)` replaces
  `scrollToEndWhenMeasurable` and animates growth frame by frame. `useChatFollowGrowth` has the same
  shape and wraps it, so every frame asks the reading hold first and the animation stops when the chat
  has to stand still.
- `native-chat-file-link-tree.ts`, `CommentMarkdown.tsx`: upstream's `groupProse` is the fifth
  argument of `linkNativeChatFilePaths`, our `namedFolders` the sixth.
- `NativeChatUserMessageBody.tsx`: mention chips are drawn in the text upstream now lays out next to
  attached images.
- `NativeChatMessageList.tsx`: the closed turn of a jump's message comes from `transcript.foldedTurnOf`.
- The rest are neighbouring imports and lines; both sides kept.

Port 323 -> 324 (2026-12-27, scheduled; upstream 324; not released): the squashed `v1.4.323..overhedge/main` diff
(`77b5e5b59e`) cherry-picked onto v1.4.324. Upstream replaced several class chains with parts that
hold each other, so 31 files conflicted:

- `README.md`: the fork's README taken whole.
- Agent hooks: `server-ingest-normalization.ts` and `server-ingest-structured.ts` are gone; our two
  account ledger calls are in `ingest/local-hook-normalizer.ts` and `ingest/structured-status-ingest.ts`.
- Updater: `updater-scheduling.ts`, `updater-menu-checks.ts`, `updater-download-install.ts`,
  `updater-nudge.ts` and `updater-build-selection.ts` are gone. `releaseUpdatesEnabled()` guards the
  same gates in `checks/chosen-build-checks.ts`, `checks/update-check-monitors.ts`,
  `checks/update-checks.ts` (2), `lifecycle/update-downloads.ts` and `lifecycle/updater-setup.ts`.
- RPC server: `runtime-rpc-lifecycle.ts` is upstream's again. `team-websocket-dispatch.ts` is now
  `OverhedgeTeamWebSocketRequests` (extends `WebSocketRequests`), built in `runtime-rpc-parts.ts`; the
  rule that a team socket is no desktop client is in `client-socket-events.ts`.
- RPC access: `teammate-method-classes.json` and the phone method lists are gone. Every method declares
  `callers: { phone, teammate }`, and `declared-rpc-callers.generated.ts` is generated from that. Ours
  declare exactly what the lists said; `runtime-rpc-mobile-message-bookmark-methods.ts` is gone. Where
  this document names `teammate-method-classes.json`, read `callers`.
- `runtime-structured-chat-services.ts` is gone: the pin wiring is in the constructor of
  `session-tabs/chat/structured-chat-host-part.ts`.
- `orca-runtime-agent-transitions.ts` is gone: `agent-session/runtime-bots-part.ts` calls
  `deferredExternalConversations`, which still installs the inbox and the account rules.
- `local-worker-start.ts`: upstream builds `launch` itself now; it starts from our settled launch, so a
  reused terminal and a new worker both keep the account.
- `claude-structured-journal-translation.ts`: the lazy `messages.journalClaudeMessage`, our `event`
  argument.
- `TaskPage.tsx`: upstream's grouped hooks, our plugin source wrapper around it.
- `main-blocking-helper-baseline.txt`, `orca-frame.d.ts`, `agent-launch-request.ts`,
  `worker-launch-handler.ts`, `claude-profile-history.ts`, `claude-bot-session-options.ts`, the two
  usage limit recovery files, `NativeChatMessageList.tsx`, `use-native-chat-picker-completion.ts`,
  `NativeChatStructuredDockFooter.tsx`, `use-native-chat-transcript-scroll.ts`,
  `MobileNativeChatForkProvider.tsx`, `use-mobile-native-chat-markdown-links.ts`: both sides kept.
- `orca-testing.mjs`, `orca-test-hooks.mjs`: generated again.
- Members our code calls moved onto parts: `db.inbox`, `db.messages`, `db.peerMail`, `db.relayQueue`,
  `db.relayAcks`; `runtime.parts.overview`, `.restarts`, `.tabClose`; `host.mutations`, `host.reads`.
  Two of our calls only looked for the old member at run time, so the type check could not find them:
  `account-switch-run.ts` (typed now) and `client-chat-roster.ts` (looks for `parts.overview`).
- Upstream's ratchets: our imports of `src/shared` are `#shared/...` now (#84575); exports nothing
  read are deleted (#82825); the eight folder pairs our slots create are in `ALLOWED_PAIRS` (#84210);
  the blocking baselines have `# overhedge fork:` rows for SQLite calls that are not new but counted
  since #82326; `tsconfig.e2e.json` includes upstream's `qrcode-browser-entry.d.ts`.
- Usage range: Codex cache schema 8 (cache writes, fast prices) and OpenCode 9 (usage dated by
  message) are known. Totals still come from upstream's own snapshot, so nothing else changes.
- Shift+Cmd/Ctrl+click on a link follows upstream's Hold Shift setting (#35094), also when a plugin
  opens that link by default.

Port 322 -> 323 (2026-12-25, scheduled; upstream 323): the squashed `v1.4.322..overhedge/main` diff
(`170f521453`) cherry-picked onto v1.4.323, because `git apply` refuses files upstream deleted. 26
conflicts:

- `README.md`: the fork's README taken whole.
- `main-blocking-helper-baseline.txt`: upstream's renamed kitty reader, our startup slot kept.
- `agent-launch-request.ts`, `automatic-pane-move.ts`, `claude-profile-settings.ts`,
  `chat-behavior-compaction-search.ts`, `App.tsx`: imports, both sides kept.
- `command-scoped-flag-help.ts`: orchestration help moved to its own file; the `--account` help
  follows.
- `root-help-text-primary.ts` (deleted upstream): commands declare `rootHelp` in their spec, so
  `account migrate` does too.
- `orchestration-worker-specs.ts`, `worker-start-agent-placement.ts`: both sides kept.
- `server-ingest-normalization.ts`, `claude-stream-json-connection.ts`: our transcript observer and
  control surface in upstream's new shape.
- `lazy-rpc-method-groups.ts`, `rpc-method-registry.ts`: upstream registers methods once, in the lazy
  groups. Ours are a typed list of such groups; the static list is gone.
- `structured-session-account-home.ts`: the runtime link became `StructuredAgentAccountHomes`; the
  pin check moved with it, the pin wiring to `RuntimeStructuredChatServices`.
- `CommentMarkdown.tsx`: upstream dropped the fading component set; named folders kept.
- `AgentTerminalPreview.tsx`: upstream no longer takes focus, so our `autoFocus` prop is gone. The
  update card's terminal needs a click before typing.
- `NativeChatMessageList.tsx`: upstream's `expandTurn` next to our linked-turn opening.
- `portable-settings.ts`: every portable setting has a settings.json name now; ours is
  `chat.followNewMessages`.
- `use-linked-turn-open.ts` is gone: upstream opens the closed turn of a jump target now.
- `ChatBehaviorSetting.tsx`: its scroll-on-send row moved to our `ChatScrollSettings.tsx` next to
  "Follow new messages", for the line limit.
- RPC method names are typed (`RpcMethodName`); error text and file codes come from `shared/errors`.
- Five test files that upstream's test prune (#81904) deleted are gone here too. Our named-folder
  cases from `native-chat-file-link-tree.test.ts` are in `native-chat-named-folder-links.test.ts`.

Left out: `.chk/from.sha` and `.chk/prev.patch`, committed by accident in the 1.4.322 port.

Port 321 -> 322 (2026-12-25, by hand; upstream 322): build 102 plus plugin link handlers, plugin task
editing, update notices, chat file names in a named folder and the journal relay fix. The 319 -> 321
port below was reviewed but never released, so this one goes out in a build straight after 1.4.319.
One commit with the whole patch, cherry-picked onto v1.4.322, 12 conflicts:

- `README.md`: only the WeChat lines differed; upstream's taken.
- `worktree-create.ts` (CLI usage): upstream added `--member`; `--account` kept.
- `usage-service.ts`: upstream gives Muse today's totals; our range query follows it.
- `worker-placement-topology.ts`, `worker-surface-factory.ts`: upstream names a worker's terminal
  after its task (`terminalTitle`); our reserved pane key kept beside it.
- `worker-start-method.ts`: upstream wraps the start in `prepareCodeWorkTip`; taken as is.
- `mobile-socket-device-key.ts`, `runtime-rpc-lifecycle.ts`: imports. Upstream lets one Relay link
  carry a teammate's other shares ("lanes"). A lane signs in by a share's device key only and never
  reaches our team access keys, which stay direct-connection only.
- `NativeChatMarkdown.tsx`, `NativeChatContextMenuItems.tsx`: both sides kept.
- `NativeChatPaneHeader.tsx`: upstream moved the split button to `NativeChatPaneSplitButton`; our
  header controls follow it.
- `WorktreeContextMenuPopup.tsx`: upstream wrapped the items for its window marker menu; the Move
  chats item sits after Hand to bot again.

Five more files merged cleanly but passed upstream's line limit, so our lines moved out of them:
`worker-startup-agent.ts` (new), one spread for the phone's bookmark and host-update methods,
one-line calls in `NativeChatAutocompleteMenus.tsx`, `NativeChatMarkdown.tsx` and
`worker-start-method.ts` (the account is resolved inside `startWorker`, so follow-ups pass it too).

Dropped: our cherry-pick of #76855 (upstream since 1.4.321).

Port 319 -> 321 (2026-12-23, scheduled, never released; upstream 320-321): the squashed
`v1.4.319..overhedge/main` diff (`b6b47002a9`) applied onto v1.4.321 with 7 conflicts, none
generated:

- `README.md`: the fork's README taken whole.
- `claude-structured-launch-resolution.ts` (and `claude-launch-account.ts`): upstream can bind a
  launch to a named account (`targetAccount`, #76653) and moved the probe into
  `claudeAccountProbe`. The chat id still goes into the probe and the launch, so a pinned chat uses
  its pin; a bound launch skips the pin, but nothing upstream passes `targetAccount` yet.
- `automatic-pane-move.ts`: upstream shares `noteRestarted` with its manual pane move; the pin
  lookup moved into it, so both record the pin as the restarted pane's account.
- `electron-sidecar-launch.ts`: upstream now keeps the sidecar's exit code and stderr itself
  (#76632), so `drainSidecarOutput` is gone. Upstream prints stderr raw into the journal, so ours
  still masks URLs and token-like runs (`sanitizeSidecarStderr`). Our own per-line cut is gone:
  upstream caps the tail at 2,048 characters. A run of one repeated character is not masked.
- `structured-agent-session-usage-limit-continue.ts`, `peer-mail-relay.ts`,
  `structured-agent-session-send-compatibility.ts`: imports, both sides kept.

Behavior added for pins, not a conflict: since 320 (#74405) a manual host account switch continues
the chats and terminals that stopped on the old account's usage limit.

- `structured-agent-session-usage-limit-account-hold.ts` read one launch home per provider and
  pass, so the first Claude chat decided for all: a pinned chat could be continued on its spent
  account, or an unpinned one missed. The key now includes the pin
  (`claude-chat-pin-limit-attribution.test.ts`).
- `manual-switch-limited-agents.ts` leaves out terminals pinned to another account: they restart on
  their pin, so the switch cannot free them.
- `claude-terminal-restart.ts` uses upstream's refusal type, which gained reasons that only the
  manual move returns; `account migrate --restart` keeps its texts and names any other reason.

Port 316 -> 319 (2026-12-23, scheduled; upstream 317-319): the squashed
`v1.4.316..overhedge/main` diff (`bc1b6b91c1`, build 91, with build-next's decisions collapse,
account rules, fork self-update and server hardening) applied onto v1.4.319 with 4 conflicts, none
generated, no behavior change of the patch. The unreleased 317 port (`overhedge/port-317`,
`cdd6c00c0e`, built from the older `f964878e33`) is superseded by this one.

- `claude-profile-settings.ts`: upstream moved the private keys into
  `claude-profile-private-settings.ts` (#74393) and added `defer`/`resume` sync modes with
  `syncUserHooks` (#75818: while Orca's hooks are deferred, a profile keeps only its own Orca
  managed commands next to the personal user hooks). That still replaces a tool's own hook entries
  in the profile whenever the default home's `hooks` change, so our per-entry keep stays: the
  `keepProfileOwnHooks(mergeSettings(...))` wrap is back on upstream's merge call (not in `resume`,
  which keeps the profile as it is), and `recordProfileSyncedHooks` runs before upstream's record
  write except in `resume` (its `defaults` are empty and would make every synced entry look like
  the profile's own). Kept entries are never Orca-managed, so `syncUserHooks` leaves them alone.
- `structured-agent-session-command-reads.ts`: upstream now returns the refreshed live commands
  with `commandsPending` from the adapter; our `withOrca` rows wrap them.
- `AppNotificationCards.tsx`: upstream's `useAppStoreFieldsWhen` import plus our two host imports.
- `config/main-blocking-helper-baseline.txt`: upstream's new settings and setup rows (the
  setup-worker row is gone) plus our +2 on settings and the `overhedge-profile-hooks.ts` row.

Found by the checks (two fix rounds, no behavior change for users):

- Upstream moved profile setup into `ClaudeProfileSetup` and launches through
  `prepareManagedLaunch` (setup plus the copied-address check of #77051); our
  `prepareLaunchForAccount` (a pinned chat's launch) now calls that member instead of copying the
  old call, so pinned accounts get the same check. The router-members ratchet row drops to 0.
- `syncClaudeProfileSettings` is async since 319; `overhedge-profile-hooks.test.ts` awaits it.
- `structured-session-account-home.ts` is at upstream's 300-line cap: our pin wiring and pin check
  fold into its existing lines.
- The account rules' 60 s tick (build-next, after the 316 port's checks) started inside runtime
  construction, so upstream's `session-tabs-inventory-stream.performance.test.ts` found a pending
  timer (the same start is on build 91; the gate's neighbours step skips performance tests). It now starts
  in `createSharedOrcaRuntime` right after construction; same moment for the app.

Found by CI (round 1 of 2): the orcad template's phone page check (`verify-mobile-web-app-bundle`)
counted 246 assets over its 235 budget (118 chunks; pristine 319 and build 91 are at 107, exactly
the ceiling). Cause: upstream's `orchestration-peer-mail-params.ts` reaches the phone page and
imported our `ClientChatRosterWire` from `client-chat-roster-contract.ts`, which also pulls in
`open-chat-contracts.ts` and its agent-session helpers; that re-split esbuild's shared chunks. The
wire schema and `CLIENT_CHAT_ROSTER_MAX` now live in the zod-only leaf
`client-chat-roster-wire.ts` (re-exported from the contract, so other callers are unchanged); the
page is back at 107 chunks / 235 assets. Keep fork imports out of modules the phone page loads, or
check `node config/scripts/build/mobile-web-app/verify-mobile-web-app-bundle.mjs` after a build:
upstream leaves no headroom.

Found by CI (round 2 of 2): upstream's chunk budget guard failed on the `journal-sql-reader-entry`
worker (static closure 2,685,024 bytes, budget 2,662,400; pristine 319 is at 2,580,343). Measured
with a local build: no fork module is in that closure. The worker reaches upstream's markdown
parser (`unified`, `micromark`, `mdast-util-from-markdown`) only through a dynamic import
(`native-chat-find-text.ts`), but our decision grammar (`decision-grammar.ts`, via
`decision-session.ts`) made the parser desktop-static: `team-chat-facts.ts` (team host port, from
the runtime RPC server) and `open-decisions-rpc.ts` (from the Claude chat status RPC) imported it
statically. So the parser moved into `node-workers-zod-desktop`, which the worker loads
(+104 KB). Both now load `decision-session` with a dynamic import in main (the team host port passes
`openSessionDecisions` into `teamChatMessageFacts`; same facts and answers). `node-workers-zod-desktop` is back at pristine 319's size.

Port 311 -> 316 (2026-12-20, supervised; upstream 312-316): the squashed
`v1.4.311..overhedge/main` diff (`c56e03195b`, tag `v1.4.311-overhedge.78`, with the team
orchestrators) applied onto v1.4.316 with 15 conflicts, none generated, no behavior change of the
patch:

- `README.md`: the fork's README taken whole.
- `config/main-blocking-helper-baseline.txt`: upstream dropped its `file-reads.ts` row; our rows
  stay (the external inbox row moved with its slot, below).
- `orchestration-worker-specs.ts`: upstream's new OpenCode effort note plus our `--account` note.
- `claude-profile-history.ts`: upstream #72846 stops unlinking a profile's `sessions` link (Orca no
  longer creates one, so a link there is the user's); our shared-sessions surface still links it
  and is now left alone by upstream. Our `orca-commands` surface stays.
- `runtime-auth-service.ts`: upstream's folder-mismatch import (#72685) plus our router-members
  import.
- `claude-launch-account.ts`: upstream narrowed the router type and added `claudeLaunchAccountHome`
  (#73136: a branched chat's fork is written where its launch will look). A pinned chat's home
  still comes first; a branch is a new chat (new session id, no pin), so it follows the selection
  as upstream intends.
- `notifications.ts`, `lazy-rpc-method-groups.ts`, `local-worker-start.ts` (upstream moved the
  args to `LocalWorkerStartRequest`), `orca-runtime-agent-transitions.ts` (upstream defers the bot
  subsystems' external conversations): imports and slots, both sides kept.
- `App.tsx`, `AppBackgroundServices.tsx`, `AppNotificationCards.tsx`: upstream lazy-loads more of
  the shell (#70830, #71760); our hosts and bridges stay mounted as before.
- `use-native-chat-picker-completion.ts`: upstream tracks the picked skill's origin for every
  item; our Orca argument apply runs before it.
- `native-chat-composer-room.ts`: upstream memoises the reply control and chats; our open-chat
  rows and the room-less open-chats context stay.

Prefer upstream (the founder's rule for account code): 316 adds
`ClaudeProfileRouter.savedAccounts()`, exactly what our prototype-merged `listAccounts()` returned,
so ours is gone and the pin, slash-choice, view, launch, Remote Control and usage-range code call
upstream's member. `claude-chat-account-router-members.ts` keeps only `prepareLaunchForAccount`.

Found by the checks (one fix round, no behavior change):

- Seven upstream files went over the 300-code-line cap with our lines, so ours moved out:
  the external inbox slot into `deferred-external-conversations.ts` (called at the same moment with
  the same runtime; upstream's `orca-runtime-agent-transitions.ts` is at exactly 300); the Remote
  Control user bubble into `claude-remote-control-user-bubble.ts`; the reserved worker session id
  into `structuredWorkerSessionId` (`structured-worker-session-id.ts`, which replaces the file's one
  `randomUUID` import); the `/` argument autocomplete into
  `deriveComposerAutocompleteWithOrcaArguments` (`orca-command-autocomplete.ts`, imported under
  upstream's name, so upstream's picker state is otherwise untouched); the room-less open-chats
  context into `open-chat-room-context.ts`; our three lazy RPC groups into
  `lazy-overhedge-rpc-method-groups.ts` (spread, like upstream's host and browser groups); the
  decision-sound provider out of `notifications.ts` into `register-core-handlers.ts`.
- Electron ratchet: 316 (#72606) makes `isOrcaSilencedByFocus` read Electron's app id on Windows.
  The decision-sound RPC runs in the runtime, so it now gets the Focus check from the Electron-side
  provider together with the sound picker (`overhedge-decision-sound-provider.ts`) instead of
  importing it.
- `orca orchestration worker-start --account` checks upstream's renamed raw `--terminal` flag
  (`terminalFlag`; upstream now resolves copied tab references).
- The launch-account pin members are optional in its router type, so upstream's narrowed test
  router type-checks; the real router has them, so pins apply as before.
- `external-inbox-host.test.ts`: since 316 `orca agent wait` reads a send that a host restart cut as
  unsent (`unproven: removed`); the inbox already treats that as final, so the batch is still never
  sent twice. A message caught exactly in that window is reported as `outcome_unknown: removed`
  rather than `submitted`.

Account code (watch items for the account-switching work, decisions/account-switching/plan.md):

- 313 moves each terminal pane only at its own usage limit (#69135) and records each pane's
  account (#69059, `terminal-pane-account-registry.ts`). A pinned Claude terminal that hits its
  limit with automatic switching on is restarted by upstream with `useSelectedAccount`; our
  spawn-preflight pin re-applies the pinned account, so it resumes on its pin, while upstream's
  registry would note the target account for that pane (found in review; 316 persists that
  registry, so later limits would cool down the target). Fixed in the port:
  `automatic-pane-move.ts` records `claudeRestartLaunchAccount` (`chat-pins/
  claude-terminal-restart-account.ts`): the pane's pin when pinned, else the target. The pane
  still restarts on its pin at each limit; moving pinned chats on a limit is the next build's work.
  `keptOldAccount` (which would stop the move) is Codex-only.
- 312 adds `/usage` in Claude and Antigravity chats (#69871, the chat's account and quota) and the
  phone's in-chat account drawer (#69188), which selects host-wide (`accounts.selectClaude`).
- #71852 drops an inherited `CLAUDE_CODE_OAUTH_TOKEN` from every launch routed to a saved account;
  our pinned launches use a `profile:<id>` preparation, so they get it too.
- #68985/#68984 ("pin launch account to root turns") record the account a run proved it launched
  under, per turn; not a per-chat choice. Still no per-chat account upstream, so pins, `/orca-account`,
  `/orca-migrate`, `orca account migrate`, `--account`, the account pill, the Move dialog and "Move
  this chat to" stay.

Updater: no new `app.isPackaged` gate; #73051 (end the macOS install listener when Restart fails) and
"Restart installs the exact macOS update Orca shows" stay behind `releaseUpdatesAllowed()`. AppImage
and .deb servers "update from paired computers" (#72446, 315) makes a Linux package's serve
(`classifyStandaloneOrcadInstall` -> `package-template`, the server unpacked to
`<userData>/orcad-artifacts`) eligible for the orcad standalone updater, which downloads official
releases from stablyai/orca. That would replace the fork's server on `orca-ide`. Fork guard:
`orcad-command-startup.ts` calls `configureOrcadRemoteUpdaterOutsideForkPackage`
(`orcad/updates/overhedge-package-orcad-updates.ts`), which keeps a package serve at "updater
unavailable, manual only" as in 311; tarballs and managed slots keep upstream's behavior. Re-check
the install kinds on every port.

Port 295 -> 311 (2026-12-16, supervised; upstream 296-302, 304-311): the 309 port
(`overhedge/port-309`, head `d74a91b71d`, build 75; verified on 2026-12-13 but never released, its
release gate stopped on visual changes and an upstream test) already re-applied `overhedge/main`
(`352a7f7215`, build 69) onto 1.4.309 with all its fixes, so this port 3-way applied that port's
diff (`v1.4.309..port-309`) onto v1.4.311 (`port-prep.sh --from origin/overhedge/port-309 --prev
v1.4.309`; `.chk/from.sha` stays `352a7f7215`, the `overhedge/main` commit it carries). 1.4.310 and
1.4.311 are large (about 1,150 commits: multiple windows, drag-out windows, Telegram, Codex
auto-switch). Nine conflicts, none generated, no behavior change of the patch:

- `README.md`: the fork's README taken whole.
- `command-scoped-flag-help.ts`: upstream's new `worktree create` flags (`--project`, `--host`,
  `--project-host-setup`, `--run-hooks`) plus our `--account`.
- `cli-argument-boundary.ts`: upstream's `--no-screenshot` plus our switches.
- `App.tsx`: upstream's lazy `ManagedSignInGate` and `useAppStoreKey`; our Move dialog and Claude
  panels hosts stay mounted.
- `AppNotificationCards.tsx`: upstream shows its star and Codex cards in the main window only
  (multi-window); our Send to chat dialog host stays in every window, since each window's Cmd+J
  opens it there.
- `claude-profile-settings.ts`: upstream's new `legacyEnvDigest` argument (auth env keys stay per
  account) inside our `keepProfileOwnHooks` slot.
- `claude-structured-session-adapter.ts`: upstream imports the MCP skills module as `mcpSkills`;
  our `claudeReadCommands` gets `mcpSkills.claudeSessionCommands` (same catalog).
- `claude-structured-journal-translation.ts`: upstream's MCP elicitation check (#68659) runs
  before our `journalClaudeMessage(..., event)` call.
- `NativeChatStructuredSession.tsx`: upstream moved the composer tab strips into
  `NativeChatStructuredComposerTrayStack`; our `OverhedgeChatDockStacks` still replaces the
  paired-server ask stack.

Found by the checks (one fix round, no behavior change): 311 makes key-scoped store subscriptions
the default (#69453: `prefer-key-scoped-selector`, and the whole-hot-map ratchet counts every
wildcard `useAppStore` selector). Our components now read through `useAppStoreKey`,
`useAppStoreFields` and `useAppStoreEntry`; a chat tab's owner is read from upstream's
`ownerInputs` (`structured-agent-session-tab-owner-cache.ts`: the tab map plus
`workspaceOwnerKeys`), and the decision alerts bridge keeps its list of chat tabs as one array
while no tab changes. The Remote Control QR loads `qrcode` lazily (`no-eager-qrcode-import`); the
decision alert Test button no longer restyles its gap (`no-restyle`; the icon keeps the spacing
with a margin). Upstream's new args test requires a switch shown bare in a usage line to refuse a
value, so `--queue` (`orca chat send`) joined `CLI_BOOLEAN_FLAGS`. Upstream's paired-server asks
test found that `pairedServerChatOrDecide` decided a non-chat ask one tick late, so a held second
ask lost its place after a decline; it now decides any ask not addressed to a chat in the same
tick, as upstream does.

Account code (the founder's question for this port: where upstream now does the same, use
upstream's): 297-311 make the opt-in automatic switching move chats and terminals at a usage limit,
skip signed-out and paused accounts, and (311) auto-switch Codex chats; all of it moves or reads the
host-wide selection. Upstream still has no per-chat account, so the pins, `/orca-account`,
`/orca-migrate`, `orca account migrate`, `--account` on launches, the account pill, the Move
dialog and "Move this chat to" stay. They already reuse upstream's mechanisms: a moved chat is
replaced by upstream's outgrown-child retirement (`retireOutgrownStructuredAgentSessionChild`,
asked through the launch account home our pin answers), terminals by upstream's
`restartAgentPaneInPlace`, and the limit row keeps upstream's host-wide switcher as its last item.
Build 69's "Continue where you left off" failing at once after "Move this chat to" most likely is
upstream #66509 (inferred from the symptom, not reproduced), fixed in 311 by #67510: a usage-limited chat with open subagents stayed bound to
the spent account because open child work blocked the retirement. Since the pin answers the
launch account home, the fix applies to a pinned move too;
`claude-chat-pin-limit-move.test.ts` checks that path from the pin store to the retirement and the
pinned relaunch. The shared Claude `sessions` folder stays (upstream still keeps it per account).

Updater: 311 wires the orcad standalone updater into production startup
(`orcad-command-startup.ts` calls `configureOrcadRemoteUpdaterForLaunch`; "headless Linux servers
update in one click"). It only configures itself for a supervisor-owned launch of a node tarball or
an activated slot under `<userData>/orcad-remote`; the deb's `orca-ide serve` under
`orca-serve.service` is neither (no `VERSION` manifest next to its install root), so it marks the
server "manual service update required" and loads nothing. The desktop's remote server update
support still answers unsupported for a deb install (`selfInstallablePackageType`). No new
`app.isPackaged` gate on the desktop update paths; every one stays behind `releaseUpdatesAllowed()`.
Windows signing-bridge one-hop (#66318) is Windows-only; the fork builds no Windows app.

Port 295 -> 309 (2026-12-13, nightly run; upstream 296-302, 304-309): the squashed
`v1.4.295..overhedge/main` diff (`352a7f7215`, build 69) no longer applied as a whole: upstream
#65095 moved `skill-guides/` to `src/cli/skills/guides/`, so `git apply` refused three
plugin-authoring references at their old paths. With the paths rewritten it applied with 23
conflicts, 15 of them ones the port to 1.4.305 (`overhedge/port-305`, head `bc1d9de845`, build 72;
verified on 2026-12-11 but never released, its release gate stopped on visual changes and an
upstream test) had already resolved. So this port 3-way applied that port's diff
(`v1.4.305..port-305`: the same `overhedge/main` commit re-applied onto 305, plus its check and CI
fixes, all described in the 295 -> 305 notes below) onto v1.4.309, with the same path rewrite: 14
conflicts, none generated, no behavior change of the patch.

- `README.md`: the fork's README taken whole. `structured-agent-session-child-exit-context.ts`:
  upstream's file (our side was the cherry-pick of #63415, which 309 contains).
- `config/main-blocking-helper-baseline.txt`: upstream's new counts plus our lines.
- Import blocks only, both sides kept (`notifications.ts` drops the import upstream removed):
  `claude-agent-sdk-control-requests.ts` (309 adds MCP Apps controls, #61171-#61175),
  `claude-message-journaling.ts`, `usage-service.ts` (today's spend for API-key logins, #62902),
  `notification-delivery-service.ts`, `paired-server-asks-store.ts`, `AppNotificationCards.tsx`,
  `worktree-card-compact-agent-row.tsx`.
- `structured-session-account-home.ts`: upstream's new Codex home fields next to our pin wiring.
- `peer-mail-relay.ts`: our `importPulled` (hub relay asks and replies first) still wraps the
  import; its callback passes upstream's new `verifiedHostId` / `stripBotIdentity` options.
- `NativeChatStructuredSession.tsx`: our `OverhedgeChatDockStacks` stays in place of upstream's
  paired-server ask stack and now hands it the controller as `session` (#63830: held asks are
  pinned from journal rows).

Found by the checks (one fix round, no behavior change): upstream #65801 removed
`formatUsageTokens`, so our Stats & Usage period view uses upstream's shared `formatTokens` (which
now prints 999,960 as "1.0M", not "1000.0k"); `formatWorkerTranscriptMessage` returns `null` for
wordless provider frames, which `/export` now skips like upstream's callers. 309's new
`app-store-performance` lint rules: our components read store actions through `appStoreActions`
and take `useShallow` from `@/store/shallow`. Three upstream files sit exactly at the 300-line cap
(code lines) in 309, so our lines moved out of them:
`structured-agent-session.ts` no longer spreads `OVERHEDGE_STRUCTURED_SESSION_METHODS` (Remote
Control button, /status); they are registered beside `STRUCTURED_AGENT_SESSION_METHODS` in
`rpc-method-registry.ts` and in the `agentSession.` lazy group. `claude-agent-sdk-control-requests.ts`
is upstream's file again; `remote-control/claude-remote-control-surface.ts`
(`createOverhedgeClaudeControlSurface`) adds `remoteControl` to upstream's surface with the same
deadline wrapper, and the stream-json and kept-agent connections call it.
`paired-server-ask-import.ts` replaces its `decideAsk` line with `chatOrDecide`
(`pairedServerChatOrDecide` in `client-chat-import.ts`, re-exported through
`paired-server-card-notices.ts`): mail for a chat here is imported as chat mail as before, any other
ask goes to `decideAsk` unchanged. Our worker-placement test's fake runtime gained `requireStore()`,
which upstream's worker placement now reads.

Found by the CI build (round 1 of 2): upstream's chunk budget guard failed on the
`orca-profiles/profile-index-store` worker (static closure 3,081,887 bytes, budget 3,072,000;
pristine 1.4.309 is at 3,052,796). Measured with a local build: our `/rc` catalog wrapper
(`claudeReadCommands` in `claude-structured-options.ts`) imported upstream's
`claude-mcp-skill-session` statically, and that options module is reachable from the CLI entries,
so the MCP skills client and the MCP SDK (`types.js`, ~44 KB) moved into `node-cli-startup`, which
the worker loads. The adapter now passes `claudeSessionCommands` into `claudeReadCommands` (the
adapter's import is upstream's again); same catalog. The decision-alert defaults also moved to
`decision-notification-defaults.ts`, so upstream's notification defaults no longer pull the
decision helpers and the mobile push modules. Closure after the fix: 3,055,568 bytes.

The orcad standalone updater is still unwired in 1.4.309 (`configureOrcadRemoteUpdaterForLaunch`
/ `setOrcadBeforeStartHook` are called only by the test harness). 306-309 add AppImage relaunch for
a supervised serve, team update policies on remote updates (#64447) and proxy-aware update checks,
all behind the same gates; no new `app.isPackaged` gate, every gate stays behind
`releaseUpdatesAllowed()`. 309's #65127 marks `/usage`, `/status`, `/config` and `/help` as
"opens in Terminal" in the static command table of terminal-backed chats; our Claude Code panels
are in structured chats, whose `/` menu comes from the session catalog plus our rows, so they are
unaffected.

Port 295 -> 305 (2026-12-11, nightly run; upstream 296-302, 304, 305): the squashed
`v1.4.295..overhedge/main` diff (`352a7f7215`, build 69) was re-applied onto v1.4.305 with a 3-way
apply; 11 conflicts, none generated, no behavior change of the patch. The port to 1.4.301
(`overhedge/port-301`, head `651b9dcd05`, build 68) was built and verified on 2026-12-09 but never
released (its release gate stopped on the flaky /memory preview screenshot); it resolved the
296-301 part of this drift, and its resolutions (below) were reused for every file upstream left
unchanged in 302-305. Resolved anew for 302-305:

- `claude-structured-launch-resolution.ts`: port-301's pin lookup plus upstream's new
  `forgetClaudeNeedsAuth` prune after the MCP delivery (#61148, #61368).
- `claude-structured-journal-translation.ts`: upstream reads the frame time once (`at`); our send
  object (`event`, carrying `remoteControlUser` for Remote Control prompts) stays the last argument
  of `journalClaudeMessage`.
- `native-notification-delivery.ts`: upstream moved click routing into
  `notification-click-route.ts` (#63207, bot notices open their chat); our decision-banner silent
  check is unchanged.

Found by the checks: upstream 304 renamed `isNotificationFocusActive` to `isOrcaSilencedByFocus`
(#61793: a macOS Focus that lets Orca through no longer mutes its sounds); the decision alert's
sound (`decision-sound-rpc.ts`) follows it, so it plays exactly when upstream's own notification
sound would. Two upstream files reached the 300-line cap: `accounts.ts` no longer lists our
`accounts.claudeChatAccounts` / `accounts.migrateClaudeChats`; `claude-chat-account-rpc.ts` exports
them with the same `requires: ['accounts']` readiness upstream gives its account methods, and they
are registered beside `ACCOUNT_METHODS` in the `accounts.` lazy group and in
`rpc-method-registry.ts`. `structured-agent-session.ts` spreads one fork list,
`OVERHEDGE_STRUCTURED_SESSION_METHODS` (`overhedge-structured-session-methods.ts`: the Remote
Control button and /status reads). No behavior change. Upstream's own
`structured-agent-session-child-exit.ts` is over the cap at the tag (pristine 1.4.305 fails
`pnpm lint` the same way); upstream split it on main right after (#63415, a pure move), and that
commit is cherry-picked (`-x`) onto the port.

Found by the CI build: upstream 304 (#61558) puts every module the usage service reaches into its
own `packed-backend-usage` chunk, and upstream's main build sits exactly at its budget of 23 chunks
loaded before `whenReady` (`main-chunk-budget-guard`). Our account ledger module
(`claude-account-ledger.ts`) is read by the usage service and written by the hook server, so the
recorder's static import pulled that chunk (and through it `packed-workers`) into startup: 25 > 23,
the build failed. `claude-account-ledger-recorder.ts` now loads the ledger module on the first
Claude hook (`import()`); records are applied once it is loaded, as hooks seen before the ledger
file was read always were. No behavior change; the build is back at 23.

Upstream 302 moves running Claude terminals on an automatic account switch (#59801), and switches
when a terminal hits its usage limit, moving busy panes at turn end (#61080; Codex and Antigravity
in 304). It is part of the opt-in automatic switching (Settings, Beta) and restarts a pane through
`restartAgentPaneInPlace`, whose new terminal is spawned through `prepareRuntimePtySpawn`, where our
pane pin sets `CLAUDE_CONFIG_DIR` again. So a pinned terminal stays on its pin, as with upstream's
manual "restart terminals on switch" since 1.4.266; at worst, with automatic switching on, it is
restarted in place once on its own account. 305's MCP-restart resume (#62328) prefixes the resume
with the folder that owns the conversation, which for a pinned pane is the pin's folder. Watch on
later ports: if upstream passes the selected account explicitly into the restart (beyond the spawn
env), pinned terminals would lose their pin on an automatic switch.

The orcad standalone updater is still unwired in 1.4.305: `configureOrcadRemoteUpdaterForLaunch`
is called only by `orcad/updates/testing/orcad-updater-harness-entry.ts` and tests. 302-305 refactor
the updater (`validatePinnedInstallPolicy` moved to `updater-pinned-install-policy.ts`, coded
rollback errors) without a new `app.isPackaged` gate; every gate stays behind
`releaseUpdatesAllowed()`.

Port-301's resolutions of 296-301, unchanged:

- `README.md`: the fork's README taken whole.
- Claude launch account (`claude-launch-account.ts`, `claude-structured-launch-resolution.ts`):
  upstream (#60193) added `followDesktopSelection`, a 4th positional parameter for WSL hosts that
  have no router and get the account from the desktop. Our pin lookup now takes the chat id as a
  5th parameter, and both launch calls pass upstream's `accountHome.path` (the kept agent's home
  first) plus `record.sessionId`. Pins only apply with a router, and upstream's new branch only
  without one, so they never meet. Upstream's new `claude-launch-account.test.ts` is kept as is;
  our pin tests moved to `claude-launch-account-pin.test.ts` (their `vi.mock` of the home resolver
  is file-wide).
- Slash catalog (`claude-structured-session-adapter.ts`, `claude-structured-options.ts`,
  `structured-agent-session-command-reads.ts`): upstream 296 adds Skills over MCP in Claude chats
  (#59693, #59694): `readCommands` returns the live catalog plus MCP skill rows
  (`claudeSessionCommands`), and a `/` read refreshes them first (`refreshCommands`). Our
  `claudeReadCommands` now wraps `claudeSessionCommands`, so `/rc` and `/remote-control` follow
  upstream's full list, and `withOrca` (`/orca-account`, `/orca-migrate`, our Claude Code panels)
  wraps the refreshed result.
- `client-ask-send.ts`: upstream (#60420) moved the asking chat's bot lookup into
  `clientAskCallerBotId`; our `requireClientForAsk` (server -> Mac chat delivery) now takes it
  from there. The same change makes `requireListeningClient` accept only live listeners (a lone
  match no longer routes however long since its last pull); for a chat address that computer now
  reaches our "away" path, so the mail waits here for its next pull, as intended. Upstream's new
  required `ClientAskListener.inFlight` is `false` on our away listener.
- `claude-bot-session-options.ts`, `worker-start-agent-placement.ts`: imports and one line each,
  both sides kept.

The updater watch item from 295 still holds: upstream wired the orcad standalone updater's
shutdown cleanup and a launch hook (#58705, #58710, #59330), but the only caller of
`setOrcadBeforeStartHook` is `orcad/updates/testing/orcad-updater-harness-entry.ts` ("never built
into a release"; its comment says a later "P12" moves the registration into the real entry).
Nothing in 1.4.301 starts the controller on an `orca serve` host. Re-check on every port: once
production startup registers it, the fork's serve would install official builds.

Port 291 -> 295 (2026-12-07, nightly run; upstream 292, 293, 294, 295): the squashed
`v1.4.291..overhedge/main` diff (`06a98cd117`, build 62) was re-applied onto v1.4.295 with a 3-way
apply; 3 conflicts, none generated, no behavior change of the patch:

- `README.md`: the fork's README taken whole (upstream added a Ukrainian link and a WeChat group).
- `src/main/updater/nudges/updater-nudge.ts`: upstream (#58988) dropped the background-checks
  condition from `checkForUpdateNudge` so `nudge.json` keeps polling with updates off; the fork's
  updater guard stays: `if (!this.releaseUpdatesAllowed())`. Every other updater gate is unchanged
  upstream and still guarded. The new orcad standalone updater controller
  (`src/main/orcad/updates/orcad-remote-updater.ts`, #58701) is defined but not wired anywhere in
  1.4.295; re-check on every port whether something starts it (it would install official builds
  on an `orca serve` host).
- `use-native-chat-picker-state.ts`: upstream's image notes (#46231) made the slash-command import
  type-only; our `deriveOrcaSlashArgumentAutocomplete` import (the `/orca-account` argument menu)
  sits next to it.

Found by the checks (4 fix rounds): upstream added its own `'orchestration worker-start'` entry to
`command-scoped-flag-help.ts` (#57484, #58940), so our `--account` help moved into it (the
duplicate key overwrote ours). Two files reached upstream's 400-line cap:
`NativeChatStructuredSession.tsx` now renders one fork element, `OverhedgeChatDockStacks`
(`src/renderer/src/components/overhedge/hub-relay/`), in place of upstream's paired-server ask
stack; it renders that stack, then our hub relay cards, and runs the Remote Control row watch (same
order, same DOM). `NativeChatComposerPane.tsx` passes its transport once as `openChatSelf`, and
`useNativeChatComposerMentions` takes `structuredWorktreeId` from it when the caller gives none.
Upstream's wide suite found two fork bugs. (1) The external inbox's `externalInbox.*` methods ship
in `agent-conversation-methods.ts`, whose lazy RPC group matched only `agent.`, so they resolved
only after some `agent.*` call had loaded the group (already so in build 62; upstream's
`lazy-rpc-method-registry.test.ts`). The group now also matches `externalInbox.`. (2) Every runtime
armed the inbox's 1 s reopen timer at construction; 295's session-tabs stream tests require a
runtime to leave no timer. `installExternalInbox` now checks for the inbox file asynchronously
(`fs/promises` `access`) and arms the reopen only when the file exists, so behavior with an inbox
is unchanged.

Upstream 292 drops the experiment gate of automatic account switching (Beta, still opt-in in
Settings, now with a cooldown and pausable accounts in 294; `claude-account-selection.ts`,
`HostAccountMutationQueue`); it still moves the host-wide selection only, so pinned chats keep their
pin. 295 adds Claude usage resets (#58802, #58843), host-wide too.

Port 287 -> 291 (2026-12-06, supervised; upstream 288, 290, 291): the squashed
`v1.4.287..overhedge/main` diff was re-applied onto v1.4.291 with a 3-way apply; 23 conflicts
(two generated). The nightly run stopped on 2026-12-05 because upstream #57091 replaced the
per-bot paired-server allowance store (`allowServer`, `isServerAllowed`, `removeServerAllowance`
are gone) with one per-server switch ("Let agents on <server> message bots here", Settings ->
Messages from other computers), and its one-time migration turns every `always = 1` row into that
switch. Two fork features kept their grants there; the founder chose option (b) on 2026-12-06
(`decisions/port-291/analysis.md`): **Server -> Mac chat delivery and the hub relay are hidden
since 1.4.291, returning on a fork-owned grant table** (no grants existed on the Mac or orca-ide,
so nobody loses one). Their grants go through `src/main/chat-routing/overhedge-grants.ts`, whose
default store allows nothing and writes nothing; their RPCs are not registered and the Cmd+J entry
is gone (`src/shared/chat-routing/overhedge-hidden-features.ts`); the logic and its tests stay (on
an in-memory store) for the return. A defensive filter keeps `overhedge:chats` and `hub-relay:%`
rows out of upstream's migration, so even a leftover row never widens (see "Server -> Mac chat
delivery"). The paired-server store, its migration, `paired-server-asks-methods.ts` and
`NativeChatPairedServerAskStack.tsx` are upstream's (our hub relay card hooks there are dropped).

Grants back (after build 60, branch `overhedge/restore-grants`, option (a) of
`decisions/port-291/analysis.md`): both features return on the fork's own tables
`overhedge_chat_grants` and `overhedge_hub_relay_cards` (`src/main/chat-routing/
overhedge-chat-grants-sql.ts`), with the same narrow scope as until 1.4.287 and never through
upstream's per-server switch; the hub relay has its own card again. No data moved (0 rows existed).
See "Server -> Mac chat delivery" and "Chat send limits and hub relay".
Other resolutions: our worker Claude account pins moved into upstream's new
`worker-surface-factory.ts` and are carried across upstream's new launch preflight
(`local-worker-start.ts`, now one `overhedge.keepAccount(preflight, resolvedLaunch)` line);
`/rc` uses upstream's new per-request deadline and `sendControl`, and the control surface's
`remoteControl` member is typed by intersection (`ClaudeRemoteControlSurface`) to keep
`claude-agent-sdk-control-requests.ts` within the 300-line cap; upstream 291's required RPC `share`
rule is `'not-shared'` on every fork method (and on our `denyRpcMethodForCaller` calls);
`client-ask-send.ts` passes upstream's new team-share filter on to `requireClientForAsk`. Upstream
291's opt-in automatic account switching (#55258) moves the host-wide selection and reads each
chat's launch home through the function our pin answers, so pinned chats keep their pin.
Upstream 291 keeps a viewed teammate workspace's tabs in the per-workspace maps under a person key
(new `check:whole-workspace-map-walk-ratchet`): the open-chat mention target and the Send to chat
sender now walk `ownWorkspaceValues` only. The tests skipped while the two features were hidden
(the relay's card flow in `hub-relay.test.ts`, the chat-mail round trip in
`client-chat-round-trip.test.ts`) run again since the grants came back.
The OpenCode usage cache is schema 8 (model fallback only, same layout) in Stats & Usage.
Upstream 291 also classifies every registered RPC for a shared agent's workspace teammates
(`src/main/runtime/rpc/callers/teammate-method-classes.json`, upstream file, entries only): the
fork's `accounts.claudeChatAccounts`, `accounts.migrateClaudeChats`, `agent.chatDirectory`,
`agent.chatSendLimit`, `agent.listOpenChats`, `agent.sendToChat` and `overhedge.usage.range` are
`refused`; `agentSession.remoteControl` (and the Claude Code panels' `agentSession.claude*` on the
release branch) are `scoped` like every chat method, `hostWindow.none`. The same methods are listed
as changing no layout in upstream's `layout-write-reply-contract.test.ts` (one line each). The chat
command guard (`/rename`, `/fast`, settings commands) now reads a chat's record only for a slash
command, so a teammate's held plain message never touches it.

Port 285 -> 287 (2026-12-03, automated run; upstream 286, 287): the squashed
`v1.4.285..overhedge/main` diff was re-applied onto v1.4.287 with a 3-way apply, leaving out two
files upstream deleted; nine conflicts (one generated). 1.4.287 is a large release (about 300
PRs). Upstream removed its Crew UI, which had been switched off in production
(`useOrchestrationPanelEnabled` was `false`; #53753): the crew panel, the crew strip
(`NativeChatCrewBackgroundTasksStatus.tsx`), `CrewRowMenu.tsx` and the crew rows of the `@` menu.
Our two hooks there were never on screen and are dropped: the crew strip's "Move crew…" button
(`OverhedgeMoveCrewButton.tsx`; the Move dialog's "Coordinator and workers" switch, the workspace
menu, Cmd+J and the account pill still open it) and a crew row's "Send message…" item. The
`@` menu's agent slot (`room.agents`, still drawn by upstream's menu) now carries our "Open chats"
rows alone, wired in `native-chat-composer-room.ts` as before; the crew helpers they used (the
rows/references shape, the ranking, the status dot) moved into our
`open-chat-agent-mentions.ts`. No visible change. Updater: upstream added Off/Check/Install update
modes and a team `disableUpdates` policy (#53707, #54434); the check, download and nudge paths
still pass the same `app.isPackaged` gates, which stay our `releaseUpdatesAllowed()` (download and
nudge now also check upstream's new mode; `updater-menu-checks.ts` needed its `electron` import
back). `claude-structured-launch-resolution.ts`: upstream made the probe env async (`probeEnv`);
the chat record still goes to `withClaudeLaunchAccountPin`. The composer picker: upstream inlined
`derive()` and moved completion into `use-native-chat-picker-completion.ts`; our `/orca-account`
argument menu prefixes both autocomplete derivations and its completion sits in the completion
hook. `accounts.ts`, `agent-conversation-methods.ts`: both sides kept. Upstream's new
`orca agent send` / `agent wait` (`agent.send`, `agent.wait`, #53784) drive a chat by Orca session
id from a script and wait for that turn; our `orca chat send` / `agent.sendToChat` deliver agent
mail between chats by name, across computers, with replies and limits. Different commands and
RPC names, no overlap to resolve. `README.md` stays the previous one (upstream only renumbered
its WeChat group).

Port 282 -> 285 (2026-12-01, automated run; upstream 283, 284, 285): the squashed
`v1.4.282..overhedge/main` diff was re-applied onto v1.4.285 with a 3-way apply. Six conflicts,
no behavior change. `worktree-create.ts`: upstream added `--retry-request`; kept with our
`--account`. `claude-structured-launch-resolution.ts`: upstream renamed the launch env to
`baseEnv` (#53378, host MCP drift); the chat record still goes to `prepareClaudeLaunchAccount`,
so a pinned chat launches on its pin. `NativeChatUsageLimitActions.tsx`: upstream moved the
usage-limit notice into a dock card joined to the composer (#53104, #53408) and made the row's
account control a `useMemo` value; it is now `upstreamAccount`, and `overhedgeLimitAccount` wraps
it in a second `useMemo` ("Move this chat to" with upstream's host-wide switch as the last item,
as before). The plugin authoring `host-api.md` keeps upstream's new `blocked`/`waiting` sentence and
our `agents.list` `hostId`; `bundled-skill-guides.ts` and `orca-testing.mjs` were taken from
upstream and regenerated. Upstream reworked the release updater (manifests carry the daemon
protocol and older-protocol releases are skipped, #53115; rollout flags; a latest-stable lookup);
no new `app.isPackaged` gate appeared, so the overhedge guard still covers every check, download
and nudge. Upstream turned on MCP servers in Orca (#48972) and now installs Claude's default hooks
into `CLAUDE_CONFIG_DIR` (#53308); a pinned chat's launch sets that to the pin's folder, so both
apply per account. Upstream's "keep chats alive through orcad and orca serve restarts" (#52854)
was reverted inside 285 (#53772). Upstream's kept-agent relay changes (#53090 line pump, #51086
bot tool relay) applied without conflict; our `enableRemoteControl` on the kept query is unchanged
and its two contract-test cases still apply.

Port 280 -> 282 (2026-11-29, automated run; upstream 281, 282): the squashed
`v1.4.280..overhedge/main` diff was re-applied onto v1.4.282 with a 3-way apply. Six conflicts.
Upstream 1.4.282 keeps Claude chat agents running while Orca restarts (#47819, macOS and Linux:
the agent outlives orcad in a daemon provider relay, and the next orcad drives it through
`ClaudeKeptAgentQuery`, which re-implements each SDK control request over the relay). That query
had no `enableRemoteControl`, so `/rc` would have answered "not available" on every chat that
survived a restart (on the server: every chat after each deploy). The control surface now takes
upstream's `ClaudeControlQuery`; `claudeQueryRemoteControl` accepts it, and the kept query gained
`enableRemoteControl` (the SDK's `remote_control` request without options, pinned by two cases
in upstream's kept-agent wire contract test). Known limit: Orca's Remote Control state is in
memory, so after a restart a kept chat whose Remote Control was on may still be on in Claude
while `/rc status` says off; `/rc on` or `/rc off` sets it again. Other resolutions, no behavior
change: the session adapter keeps upstream's `controlActions` helpers and still adds our slash
commands in `readCommands`; message journaling runs upstream's new compaction rows (#48929)
before our `remoteControlUser` send object; both account runtime capabilities kept (upstream's
mobile sign-in, our Claude launch account); the Tasks source bar is upstream's new segmented
group (#50485, #50486), with our plugin source buttons inside it in upstream's new button style
(our plugin page keeps its own header: follow-up, it does not use upstream's `RailPageHeader`
yet); the generated `orca-testing.mjs` was taken from upstream and regenerated. Upstream 1.4.282's
Antigravity account work (#50216, #51498) is host-wide and agy-only (see "Overlap").

Port 278 -> 280 (2026-11-27, automated run; upstream 279, 280): the squashed
`v1.4.278..overhedge/main` diff was re-applied onto v1.4.280 with a 3-way apply. Seven conflicts,
no behavior change. Upstream wrapped many Main/Shared zod schemas in `lazyZodSchema` (#50007 and
follow-ups); in five of ours (`plugin-declarative-catalog.ts`, `plugin-host-api-panel-methods.ts`,
`plugin-host-api-workspace-methods.ts`, `agent-launch-params.ts`,
`orchestration-worker-start-params.ts`) upstream's lazy version was taken and our fields re-added
inside it (Badge `color`, `agents.list` `hostId`, `project.list` `hostLabel`/`unreachableHostIds`,
`agent.launch` `claudeAccount`, worker-start `account`). `worker-launch-handler.ts`: both imports
kept. `local-worker-start.ts`: upstream's `--retry-of` now keeps the retried worker's agent, model
and effort (#50091) and moved launch prep into `resolveLocalWorkerStartLaunch`; our worker account
is attached to its result (`withLocalWorkerClaudeAccount`, replacing
`prepareLocalWorkerStartWithClaudeAccount`), still before the Run is bound, so a retried Claude
worker without `--account` follows its coordinator's pin like a new one. Upstream's relaunch of a
Claude terminal on an account switch got sturdier (#50362, #50449: it keeps the old terminal when
it cannot relaunch in the pane); `account migrate --restart` uses that code and gains it, and
reports the new `saved_layout_differs` refusal like the others (nothing stopped, manual command
printed). Upstream's new `zod-prefer-lazy-schema` ratchet (#50160) made us wrap our own Main/Shared
schemas in `lazyZodSchema` too; the paired server answer schemas moved to
`plugin-host-paired-server-answers.ts` (file length limit). No behavior change from either.

Port 273 -> 278 (2026-11-26, automated run; upstream 274, 277, 278): the squashed
`base-273..patch-273` diff (task sources, status colours and task board included) was re-applied
onto v1.4.278 with a 3-way apply. Two conflicts: the structured-session account home (upstream
added a before-first-turn catalog read for providers that follow the selection until the first
turn; our Claude pin check now sits ahead of it, so a pinned chat still resolves to its pin), and
the generated `orca-testing.mjs` (took upstream's, regenerated with
`pnpm generate:plugin-declarative-runtime`). Upstream 1.4.278 (#45478) now restarts idle native
Claude chats on a newly selected host-wide account; it decides "on another account" through the
same launch account home, so pinned chats are left on their pin (see "Overlap").

Port 266 -> 273 (2026-11-24): the squashed `base-266..patch-266` diff was re-applied onto v1.4.273
with a 3-way apply (no merge of the 266 release branch). Hand-resolved conflicts: worker-start
params/spec/handler/method (upstream added `--for` and chat lineage), the structured-session
account home (upstream dropped the bot flag), replay-turn resolution (upstream's answered-turn
identity), and process listing (upstream builds the chat host's deps in a factory). Upstream
dropped the Claude session test support in #46786; the two files are restored from 266 for our
Remote Control test. Then the `overhedge/peers` code commits were cherry-picked (`-x`).

## What the patch adds

- `/rc` and `/remote-control [on [name]|<name>|off|status]` in native Claude chats: Orca toggles
  Claude Code Remote Control on the chat's live Claude child (Agent SDK `enableRemoteControl`) and
  answers with a status row; nothing reaches Claude (a malformed form gets a usage row). While it is
  on, prompts typed in claude.ai or the Claude app show in the Orca chat as user rows, and their
  replies as normal turns (`claude-remote-control-user-turn.ts`).
- The slash menu of a Claude chat lists `/rc`, `/remote-control` (live child only),
  `/orca-account` and `/orca-migrate`, appended to the catalog the server already reports. After
  `/<command> ` the menu offers the arguments: the host's managed accounts and `auto`, then
  `--with-workers`; `on`, `off`, `status`. `/orca-account` and `/orca-migrate` also exist in
  terminal Claude, as Claude Code custom commands Orca installs. See "Arguments of our commands".
- Per-chat Claude account pins: `/orca-account [<account>|auto]` and
  `/orca-migrate <account>|auto [--with-workers]` in a Claude chat; `orca account migrate` on the
  CLI (with opt-in `--restart` for terminal Claude tabs: on a headless server, once the turn has
  ended, upstream's restart-in-place stops the tab's terminal and resumes the conversation in a new
  terminal in the same pane, which the pin routes to the account). Workers inherit their
  coordinator's pin.
- `--account <id|email>` on `orca agent launch`, `orca worktree create --agent claude` and
  `orca orchestration worker-start`: the new Claude chat or terminal is pinned before it starts.
  This differs from upstream's `orca account select --agent claude --account ...` (new in 1.4.266),
  which changes the host-wide selection for every later launch.
- The fork's desktop builds never update themselves to an official release:
  `releaseUpdatesEnabled(installMode)` (`src/main/updater/overhedge-release-updates.ts`) is false
  for a darwin or linux build whose version carries `+overhedge.`, and the updater's checks,
  downloads, nudges and pinned/local-build picks go through it
  (`UpdaterScheduling.releaseUpdatesAllowed()`). Exception: Linux `orca serve` (install mode
  `supervised-headless-serve`/`unsupported-headless-serve`, i.e. the team server) keeps upstream's
  behavior, which never installs a release on its own (see "Server facts"). See "Linux desktop app".
- Plugin chat send: `chat.list` / `chat.send` behind a new `chat:send` capability. See "Plugin
  chat send" below.
- Cross-account Claude peers: every Claude chat or terminal on the host lists and messages every
  other one (ListAgents / SendMessage), whatever managed account or System default it runs under.
  See "Cross-account Claude peers" below.
- Plugin task sources: a plugin's `taskSource.<id>.*` worker commands become its own tab on the
  Tasks page (used by our ClickUp plugin). See "Plugin task sources" below.
- Plugin status colours: a task source's status and options, and a components panel Badge, can
  carry a `#rgb`/`#rrggbb` colour that Orca draws like Linear's state pill. See "Plugin status
  colours" below.
- Plugin task board: a task source can offer a Kanban board (status columns, drag and drop to
  change status) beside its list. See "Plugin task board" below.
- Plugin projects on paired servers: in the desktop app, a plugin's `project.list` also lists the
  projects of each paired Orca server, `workspace.create` for one of them makes the workspace
  (and starts its agent) on that server, and `agents.list` reads its agents there. See "Plugin projects on paired servers" below.
- Chat mentions of open chats: the `@` menu of a native chat has an "Open chats" group listing
  every open chat and agent terminal on this computer and on each paired Orca server, by the
  name the user gave it; picking one inserts upstream's agent pill, and the sent message tells the
  agent exactly how to reach that chat. See "Chat mentions of open chats" below.
- Send to chat: a "Send to chat…" picker sends a person's message from the chat they are in to
  any other open chat on this computer or a paired server, as agent mail the recipient can reply
  to. See "Send to chat" below.
- Chat send limits and hub relay: every fork chat send (Send to chat, `orca chat send | reply`, the
  hub) is rate limited per (sender, recipient) and audited without bodies; a server can reach a
  chat on another server it is not paired with through the desktop as hub, after the founder
  allows that server pair once (hidden in build 60, back on the fork's own grant table and card
  since). See "Chat send limits and hub relay" below.
- Decisions in native chats: an agent marks what it needs the person to decide with
  `> [!DECISION]` blocks; the chat numbers them across messages, draws each as a card with quick
  answers, and collects the answers in a panel above the composer that sends them with the next
  message. See "Decision cards and answers panel" below.
- Server → Mac chat delivery: a chat on a paired server messages a chat on the desktop that pulls
  from it (`orca chat send --to "<name>@<Mac>"`, over a chat-capable `--on-client`), once a person
  on the Mac allowed that server; mail for an away Mac waits up to 24 h. Hidden in build 60, back
  on the fork's own grant table since. See "Server → Mac chat delivery" below.
- Fork self-update: each fork build checks the fork's own GitHub releases every few hours and
  shows a notice with the release notes; the Mac app and the AppImage update on one click
  (checksum, data backup, one previous build kept, relaunch), servers only show it. Upstream's
  updater stays off. See "Fork self-update" below.

## Overlap with upstream (checked against v1.4.330)

Re-checked for 1.4.330 (2027-01-02): no per-chat Remote Control switch, message bookmarks or plugin
link handlers in upstream `src` (`remoteControlAtStartup` in `claude-profile-state.ts` is only a name
it copies between profiles); `contributes.taskSources` still reserved. `moveTarget` is read in
`structured-agent-session-usage-limit-send.ts` and still has no caller that sets it, so the pins are
still needed. New next to our account code: a Claude terminal at its limit is continued on another
account even while a background command runs (#87595), an account keeps its own permission rules and
plugins on a settings sync (#102544), a manual account pick keeps waiting chats scheduled (#95858).
**Servers that update themselves** (#96332, #96380, #96540): orcad looks for a release, downloads it
and restarts onto it once the server is quiet. The schedule only starts on a configured updater and
`refuseOfficialOrcadUpdates` never configures one, so a fork server does none of it; the "Update
automatically" switch for servers has no effect here.

Re-checked for 1.4.327 (2027-01-02): no `enableRemoteControl` in upstream `src`;
`contributes.taskSources` unchanged. Upstream's file links now group a split text run for Find
(`groupProse`), which sits beside our named folders. Its chat follows growing text with a short
animation; ours decides first whether the chat may move at all.

Re-checked for 1.4.324 (2026-12-27): no `enableRemoteControl`, bookmarks or plugin link handlers in
upstream `src`; `contributes.taskSources` still reserved, #26282 still open; no `/rc`,
`/remote-control`, `/orca-account` or `/orca-migrate` chat commands upstream (its new settings page has
the id `orca-account`, which is no command). **Per-chat accounts are nearly there:** #76833, #76744,
#76848 and #77024 move one chat to another account at its usage limit, with its queue, tasks and
restart handling. The move only starts from `moveTarget`, which nothing but tests sets, so our pins
are still needed. The next release may switch it on; then the founder decides whether pins move onto
it. Next to our account code: #82148 (see "What changes between 1.4.323 and 1.4.324") and #84263,
which skips accounts that already refused the same message.

Re-checked for 1.4.323 (2026-12-25): no `enableRemoteControl` in upstream `src`;
`contributes.taskSources` still reserved, #26282 still open. **Per-chat accounts are getting
closer:** #76775 adds the queue and ownership checks for moving one chat to another account
(`structured-agent-session-account-move-*.ts`), but only its own test imports them, and
`targetAccount` still has no caller, setting, command or UI, so our pins are still needed. Next to
our account code: #81854 removes copied project MCP servers the default config dropped, #80421 says
when an environment credential replaced the saved account, #80420 names the account a failed turn
ran on, #78134 lets Claude finish saving a renewed login before a chat stops.

Re-checked for 1.4.322 (2026-12-25): no `enableRemoteControl`, bookmarks or plugin link handlers in
upstream `src`; `contributes.taskSources` still reserved; `targetAccount` still has no caller, so
per-chat pins are still needed; `claude-profile-history.ts` unchanged. New next to our account code:
#79750 keeps project MCP servers added on a saved account, #78833 keeps handmade skill links.

Re-checked for 1.4.321 (2026-12-23): no `enableRemoteControl` in upstream `src`; `--account`
upstream is still `account select|rm`, the Google and bot commands; `contributes.taskSources` still
reserved and empty, #26282 still open (updated 2026-12-23); no `/rc`, `/remote-control`,
`/orca-account` or `/orca-migrate` entries upstream; `claude-profile-history.ts` unchanged; updater
gates unchanged. **Watch per-chat accounts:** #76653 and #76678 ("Prepare per-chat account choices",
"Prepare a specific Codex account for one chat launch") add a `targetAccount` to chat launches. In
321 it has no caller, setting, command or UI, so our pins are still needed; when upstream wires it
up, the founder decides whether pins move onto it. #74405 (continue limited chats and terminals
after a manual switch) follows the host-wide selection; pinned chats and terminals stay on their
pin (port 319 -> 321 notes). #76707 refuses to resume a conversation the launch account cannot
read; with the shared history folder every managed account can. The other account work is WSL
address checks (#77202, #77215) and personal skills linked one by one (#76604).

Re-checked for 1.4.319 (2026-12-23): no `enableRemoteControl` in upstream `src`; no per-chat Claude
account pins (`--account` upstream is still `account select|rm`, the Google and bot commands);
`contributes.taskSources` still reserved and empty, #26282 still open (updated 2026-12-22); no
`/rc`, `/remote-control`, `/orca-account` or `/orca-migrate` entries upstream;
`claude-profile-history.ts` unchanged. Account work in 317-319 is profile hygiene, not per-chat
choice: personal provider settings stay out of managed profiles (#74393, private keys now in
`claude-profile-private-settings.ts`), deferred Orca hooks with personal shortcuts kept (#75818,
see the port notes: our per-entry hook keep stays), private files (credentials, `.claude.json`)
never shared into a profile even through links (#74438), a direct connection for saved accounts
whose custom API address has no key (#77051), large Keychain logins over stdin (#75401). None
touches the shared `sessions` link or the pins. 319's agent CLI auto-updates (#77090, on by
default, Claude Code updated while idle on native macOS/Linux installs) are wired in the desktop
core, not in our code. Updater: only "no server update offer without a server build" (#73429);
every gate stays behind `releaseUpdatesAllowed()`.

Re-checked for 1.4.316 (2026-12-20): no `enableRemoteControl` in upstream `src`; no per-chat Claude
account pins (`--account` upstream is still `account select|rm`, Google and bot commands);
`contributes.taskSources` still reserved and empty; no `/rc`, `/remote-control`, `/orca-account` or
`/orca-migrate` entries upstream (upstream's new `/usage` card is its own row and our command table
does not intercept it). `claude-profile-history.ts` changed (#72846): upstream stops unlinking
`sessions` but still does not share it, so our shared registry stays and upstream no longer undoes
it. `ClaudeProfileRouter.savedAccounts()` (new) replaced our `listAccounts()`. Per-pane automatic
switching (313) and per-turn launch-account proofs are host-wide or per-run, not per-chat choices
(port 311 -> 316 notes).

Re-checked for 1.4.311 (2026-12-16): no `enableRemoteControl` in upstream `src`; no per-chat
Claude account pins (`--account` upstream is still `account select|rm` and Google/bot commands);
`contributes.taskSources` still reserved and empty; no `/rc`, `/remote-control`, `/orca-account` or
`/orca-migrate` entries upstream; `claude-profile-history.ts` unchanged (310-311 change only
`claude-profile-settings.ts`, see the port notes). 310's "Accounts in one tidy list" (Settings) and
311's Codex auto-switch and "preserve the launch account when reattaching a chat" (#64800, the
account a run proved it launched under, used for reattach and idle retirement) are host-wide or
provider records, not per-chat choices; pinned chats keep their pin. The orcad standalone updater
is now wired in production but does not apply to the deb serve (port 295 -> 311 notes).

Re-checked for 1.4.309 (2026-12-13): no `enableRemoteControl` in upstream `src`; `--account`
upstream is still `account select|rm`, the Google commands and `bot google-setup`;
`contributes.taskSources` still reserved and empty, #26282 still open (updated 2026-12-13); no
`/rc`, `/remote-control`, `/orca-account` or `/orca-migrate` entries upstream (#65127 only flags
upstream's own `/usage`, `/status`, `/config`, `/help` rows of terminal-backed chats as opening in
Terminal); `claude-profile-history.ts` unchanged; no name addressing or replies in `orca agent
send`. `restartAgentPaneInPlace` (306-309: keeps recent output, keeps paused Codex goals
paused) still spawns through the normal path, so pinned terminals keep their pin. Upstream 307's
"a Claude usage limit counts only against the account it ran on" (#64542) reads the account a
chat ran on, which for a pinned chat should be its pin (inferred from the release notes, not
verified in code). Updater: no new gate; the orcad standalone
updater is still unwired (port 295 -> 309 notes).

Re-checked for 1.4.305 (2026-12-11): no `enableRemoteControl` in upstream `src`; `--account`
upstream is still `account select|rm`, the Google commands and now `bot google-setup`, and 305
only refuses an empty value (#63294); `contributes.taskSources` still reserved and empty, #26282
still open (updated 2026-12-11); no `/rc`, `/remote-control`, `/orca-account` or `/orca-migrate`
entries upstream; no upstream change to the `@` composer's chat lists since 295;
`orca agent send` only accepts copied chat tab ids too (#61752), still no name addressing or
replies; `claude-profile-history.ts` unchanged. Upstream 302's in-chat agent switch (Claude to
Codex and back, #56200, #59971) changes a chat's agent, not its Claude account; our pin is keyed
by the chat's session id, so whether a chat switched away and back to Claude keeps its pin depends
on that id surviving the switch (not verified in this port; re-check by hand). Automatic
account switching now also covers terminals (302, 304): host-wide, and pinned terminals stay on
their pin (port 295 -> 305 notes). Updater: no new gate; the orcad standalone updater is still
unwired (port 295 -> 305 notes).

Re-checked for 1.4.301 (2026-12-09): no `enableRemoteControl` in upstream `src`; `--account`
upstream is still only `account select|rm` and the Google commands; `contributes.taskSources` still
reserved and empty, #26282 still open (updated 2026-12-09); no `/rc`, `/remote-control`,
`/orca-account` or `/orca-migrate` entries upstream (upstream's `orca-account` is its Orca cloud
sign-in settings pane, not a slash command); no upstream change to the `@` composer room or to
`orca agent send`; `claude-profile-history.ts` unchanged. Upstream 296's Skills over MCP add rows to
the `/` menu from HTTP MCP servers; ours are appended after them (port 295 -> 301 notes). Account
switching in 297-299 (switch-or-wait in the usage-limit notice, signed-out accounts skipped, saved
logins verified before a switch, usage gauges and "Use reset" on account cards, the pause button
removed) still moves the host-wide selection only; pinned chats keep their pin. Updater: no change
to the gates we guard; the orcad standalone updater is still unwired (port 295 -> 301 notes).

Re-checked for 1.4.295 (2026-12-07): no `enableRemoteControl` in upstream `src`; no per-chat
Claude account pins (`--account` upstream is only `account select|rm` and Google commands);
`contributes.taskSources` still reserved and empty, #26282 still open; no `/rc`,
`/remote-control`, `/orca-account` or `/orca-migrate` entries upstream; no upstream change to the
`@` composer room or to `orca agent send`; `claude-profile-history.ts` unchanged. Updater: same
`app.isPackaged` gates as 1.4.291, all guarded (see the port 291 -> 295 notes for the unwired orcad
updater controller). Bullets below still hold.

- Remote Control in native Claude chats (`/rc`, `/remote-control`, phone prompts shown in the
  chat): not in upstream (re-checked in 1.4.295). Upstream has no `enableRemoteControl` call; its
  `remoteControl` strings are Codex app-server status (1.4.285 adds the `remoteControl/status/changed`
  frame as status chrome), runtime-environment diagnostics and Claude settings keys carried between
  profiles (1.4.285 adds `autoAddRemoteControlDaemonWorker`). Still needed. Since 1.4.282 a Claude chat agent can
  outlive Orca (#47819) and is then driven through `ClaudeKeptAgentQuery`; our
  `enableRemoteControl` on it must stay in step with the SDK (the kept-agent contract test checks it).
- Slash-menu entries for our commands: still needed (upstream lists the provider's catalog only;
  1.4.280 adds installed and Antigravity skills before the first message, #49906, #50262).
- Idle native chats after a host-wide account switch (new in 1.4.278, #45478): upstream stops each
  idle Claude chat whose agent runs on another account than the new selection, so its next turn
  resumes on the selected account (`structured-agent-session-account-switch.ts`,
  `retireStructuredAgentSessionChildOnOtherAccount`). "Other account" is measured against the
  launch account home, which our patch resolves to the pin for a pinned chat, so pinned chats keep
  their agent and pin; unpinned chats follow upstream. Compatible, nothing to change.
- Chat mentions of open chats: upstream 1.4.287 removed the crew rows of its `@` menu with the
  disabled Crew UI (#53753); the menu lists room bots and files, and still draws an agent group
  (`room.agents`), which now holds only our open chats. On each port check whether upstream fills
  `room.agents` again or lists other chats in `@` (`useNativeChatComposerMentions`); if it lists
  every open chat, drop ours.
- Chat-to-chat sending: upstream 1.4.287 adds `orca agent send <session id> <text>` and
  `orca agent wait` (`agent.send`/`agent.wait`, #53784): a script or agent hands one chat on this
  host (or a paired one via `--environment`) a prompt by Orca session id and waits for that turn.
  Ours (`orca chat send`/`reply`, Send to chat, `agent.sendToChat`) addresses chats by the name a
  person gave them, delivers agent mail the recipient can reply to, with rate limits, audit, the
  hub relay and server → Mac delivery. Separate names, no collision; re-check if upstream adds
  name addressing or replies to `agent send`.
- Plugin chat send (`chat.list`/`chat.send`) and Badge/status colours: not in upstream 1.4.287
  (no `chat:send` capability; Badge has no `color`; `ui.catalog` was 4 in 1.4.282).
- Per-chat account pins and `--account` on launches: not in upstream. Upstream's account model is
  host-wide: `orca account select`, the status-bar switcher and Settings -> Claude ("add accounts
  only if you want quick switching without moving chat sessions"; all present since 1.4.266).
  1.4.273 adds usage/sign-in fixes (#47834, #46099, #46002, #42644) and auto-continue of
  usage-limited chats after an account switch or relaunch (#47079, #47221), not per-chat accounts.
  1.4.278 makes a selection change atomic with a restore on failure
  (`claude-account-selection-sync.ts`) and adds the idle-chat move above; still host-wide.
  1.4.280 only polishes account rows; its notes list "Auto account switching" under "Coming soon"
  (re-check when it ships: it may move chats between accounts on its own). 1.4.282 makes an
  Antigravity account switch move every agy chat at its next message (#50216) and frees
  usage-limited agy chats on a switch, with a "Switch account" menu in their usage-limit row
  (#51498): agy only, and it still switches the host-wide selection, not one chat. It reuses the
  same "launched on another account" retirement as Claude's switch, comparing a saved-account key
  only where the home cannot tell accounts apart (agy); Claude chats are still compared by
  launch account home, so pinned chats stay on their pin. 1.4.283-285: account list search and an
  active badge (#52261), the Claude organization in the account list (#52166), agy login
  follow-up (#51255), Claude's default hooks written to `CLAUDE_CONFIG_DIR` (#53308); still
  host-wide, and "Auto account switching" is no longer listed under "Coming soon" in 1.4.284/285
  without having shipped. 1.4.286-287: usage attributed to the account a reading came from
  (#43087), usage-limited chats held on the limited account while their agent still owes work
  (#54237) and idle agents restarted after a limit resets (#54328), an opt-in Antigravity usage
  meter; 1.4.287's "Coming soon" lists "Antigravity account switching next, plus auto account
  switching" again. Still host-wide. 1.4.291 shipped opt-in automatic switching (#55258); 1.4.292
  moves it to Beta without the experiment gate (cooldown, custom account names), 1.4.294 lets a
  saved account be paused, 1.4.295 adds Claude usage resets; all move or read the host-wide
  selection. Still needed.
- Terminal restart on an account change: upstream restarts running terminal Claude tabs when the
  host-wide account switches (Settings "When you switch accounts while Claude is running in
  terminals": Ask / Always restart / Never restart; `claude-running-pane-account-move.ts`,
  `restart-agent-pane-in-place.ts`; #44057, #44431, #44931 in 1.4.266, #45674 and #44661 in 1.4.273,
  #50362 and #50449 in 1.4.280).
  That covers the restart mechanism but not a per-chat move. So `orca account migrate --restart`
  now uses upstream's `restartAgentPaneInPlace` (stop the terminal, resume the conversation in a
  new terminal in the same pane, which our pane pin routes to the account) instead of our own
  `/exit`-typing sequence; the screen proof, exclusive input hold and our edit to
  `terminal-input-admission.ts` are gone. Partly covered -> adapted.
- Cross-session/peer messaging: upstream 1.4.273 adds paired-host peer questions
  (`peer_questions_out`, orchestration schema 50); it does not share Claude's `sessions` folder
  across accounts. Our peers change stays.
- Plugin task sources on the Tasks page: not in upstream (1.4.301 still keeps
  `contributes.taskSources` reserved and empty; 1.4.278 adds plugin-contributed MCP servers, a
  different contribution point); community PR #26282 (still open on 2026-12-09, last updated that
  day) would add it. On every port check
  `git grep -n taskSources v<new> -- src` and whether #26282 or a similar change landed: if
  upstream ships plugin task sources, the founder decides whether our plugin moves to upstream's
  contract (our item/filter/detail shapes follow #26282, so that should be a small change).

## Plugin task sources

Merged into `overhedge/patch-273` from `overhedge/task-sources` (2026-11-25); a port carries it
like the rest of the patch.

A plugin can add its own tab to the Tasks page next to GitHub, GitLab, Linear and Jira (made for
our ClickUp plugin). Upstream keeps `contributes.taskSources` reserved and empty (community PR
#26282 is open, unreviewed); this is a small stand-in until upstream ships one.

Contract for a plugin (`execution: "trusted-worker"`, a `main` worker):

- Declare worker commands in `contributes.commands`: `taskSource.<id>.list` (required; its
  `title` is the tab's title), `taskSource.<id>.get` and `taskSource.<id>.action` (optional).
  `<id>` is letters/digits with `-`/`_`. The manifest stays valid on stock Orca, where these are
  just palette commands; on the fork they leave the palette and become the tab. The tab's icon is
  the plugin's first panel icon.
- Register them with `orca.commands.register(id, (args) => result)`:
  - `list({ query, filters, cursor? })` -> `{ items, nextCursor?, filters?, notice? }`
  - `get({ itemId })` -> `{ item, bodyMarkdown?, actions? }`
  - `action({ itemId, actionId, value? })` -> `{ message?, detail? }`
- `item`: `{ id, title, status?: { label, tone: open|active|blocked|review|done|closed, color? },
  priority?, owner?, labels?, updatedAt?, summary?, url? }` (http(s) only). Items, filters and
  details are the shapes of PR #26282; unknown fields are dropped, so a #26282 `start` recipe does
  no harm. `filters`: `[{ id (kebab), label, options: [{ value, label }], defaultValue? }]`; the
  selected values come back in `list` params.
- `actions`: `[{ id (kebab), label, options?, value?, primary? }]`. Without `options` it is a
  button; with them a menu (e.g. `set-status` with the list's statuses and the current `value`;
  `start` with projects from `project.list`, whose handler calls `workspace.create({ projectId,
  hostId, name, agent, prompt, open: true })`). Return `detail` to repaint at once.
- The renderer validates every answer (`src/shared/plugins/tasks/plugin-task-source-schema.ts`)
  and shows the plugin's error text. A demo source for tests:
  `src/shared/plugins/tasks/demo-plugin-task-source.fake.ts`.

The worker runs in the desktop's main process, like every plugin worker, so with a paired Orca
server the tracker is called from the desktop; `workspace.create` with a `runtime:` host creates
the workspace on the server. Upstream files touched: `TaskPage.tsx` (wrapped, 3 lines),
`SourceBar.tsx` (2), `plugin-list-projection.ts` (3), `plugin-list-entry.ts` (3), `en.json`
(one block at the top). Everything else is in `components/task-page/plugin-sources/` and
`src/shared/plugins/tasks/`.

## Plugin status colours (former branch `overhedge/status-colors`)

Made for our ClickUp plugin (0.4.2), whose statuses have their own colours. A plugin colour is
untrusted, so it is accepted only as `#rgb` or `#rrggbb` (`^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$`:
no names, alpha, `var()`, functions, spaces or `;`) and only ever reaches a React `style` object,
through Linear's own pill helpers (`getLinearStatePillStyle`, `getLinearStateMarkerStyle`: tinted
background and border, text and dot mixed toward `--foreground`, so it reads in light and dark).
The renderer checks it again right before use (`plugin-status-color-style.ts`).

- Tasks page: optional `color` on an item's `status` and on action and filter `options`. An invalid
  value is dropped (`.catch(undefined)`); the rest of the answer still shows. With a colour the
  status pill drops its tone classes and gets the tinted pill plus a dot; status menu items, the
  menu button's current value and filter options get a dot. Without one, the tone pill as before.
  The page sends `features: ['status-color']` in every command's params (list, get, action), so a
  plugin can send plain labels plus `color` and keep its own fallback for older builds.
- Components panels: `Badge` takes an optional `color` beside `tone`. A valid one draws an outline
  badge in that colour with a dot; an invalid one is dropped with the usual "ignored invalid color"
  warning, and the tone badge shows. A plugin feature-detects it with `ui.has('Badge', 'color')`
  (the props table in `plugin-declarative-message-names.ts` that `ui.has` reads). The catalog
  version (`ui.catalog`, 4) is not bumped: upstream owns that number and may give 5 a different
  meaning. Stock Orca drops the prop with a warning, so plugins should check `ui.has` first.
- Component fixtures for both: `components/plugins/status-color/PluginStatusColor.fixture.tsx`
  (`pnpm fixtures:shot 'PluginStatusColor*' --theme both`).

Upstream files touched: `plugin-declarative-catalog.ts` (Badge schema, 3 lines),
`plugin-declarative-message-names.ts` (Badge props, 2), `PluginDeclarativeView.tsx` (Badge case
and import, 6), `orca-components.d.ts` (`BadgeProps`, 5), plus the regenerated
`orca-runtime.mjs`, `orca-testing.mjs`, `skill-guides/.../components.md` and
`bundled-skill-guides.ts` (rerun `pnpm generate:plugin-declarative-runtime` and
`pnpm generate:plugin-authoring-skill-references` after a port). Everything else is in new files
(`src/shared/plugins/tasks/plugin-status-color.ts`, `src/renderer/src/components/plugins/status-color/`)
or in our task-source files.

## Plugin task board (former branch `overhedge/task-board`)

Made for our ClickUp plugin (0.5.0): a **List / Board** switch on a plugin task source tab,
remembered per source (`localStorage` `overhedge.tasks.pluginSource.view`, at most 20 sources).

Contract (feature-detected like `status-color`; the page now sends `features: ['status-color',
'board']` with every command, from `src/shared/plugins/tasks/plugin-task-source-features.ts`):

- `list` may answer `board: { columns: [{ value, label, tone, color? }], moveActionId }`: the
  columns for the current filters in the order to show (1..50, unique `value`s; `color` checked
  like a status colour), and the kebab id of the action a drop runs. A malformed `board` is dropped
  (`.catch(undefined)`) and the tab stays list-only, as for a source without one. The switch shows
  only when the last answer had a board.
- An item's `status` may carry `value`, the column it sits in; without it the label is matched (any
  case). Items whose status no column names get extra lanes after the columns (not drop targets),
  so nothing listed disappears.
- A drop (or the card's Move menu) calls `action({ itemId, actionId: moveActionId, value:
  column.value })`, the same command and status path as the detail pane's menu. The card moves at
  once; the answer's `detail.item` replaces it; an error puts it back (only while it still shows the
  move, so a refresh in between wins) and shows the source's message in a toast. A card cannot be
  dragged again while its move runs.
- Paging: the board shows the list's items. Each column has **Load more** while the list has a next
  page or the column its own: `list({ ..., column: value, cursor? })` asks for that column only, with
  its own cursor (a failure is a toast; the board stays). Requests happen only on a click, so the
  board costs a source no more than the list.

Renderer: `PluginTaskBoard.tsx` (columns side by side in the Jira board's look: `w-72` lanes,
status pill header, Jira-style cards with id, priority, title and assignees), using Jira's drag
payload (`writeJiraBoardIssueDragData`/`readJiraBoardIssueDragData`, HTML5 drag and drop with the
Electron hidden-`getData` fallback), `PluginTaskBoardPane.tsx` (moves, pending cards, toasts),
`plugin-task-board-columns.ts` (sections, move and revert), `plugin-task-board-move.ts`,
`plugin-task-view-mode.ts`, `PluginTaskViewToggle.tsx` (Linear toolbar's switch look). The detail
pane opens beside the board with a close button. Tests: `plugin-task-board-columns.test.ts`,
`plugin-task-board-move.test.ts` (with the demo source: optimistic move, rollback, refresh during a
move), `plugin-task-view-mode.test.ts`, and the board cases in `plugin-task-source-client.test.ts`
and `plugin-task-source-schema.test.ts`. Fixture: `PluginTaskBoard.fixture.tsx`
(`pnpm fixtures:shot 'task-page/plugin-sources/PluginTaskBoard*' --theme both`), the demo source
behind a stubbed `window.api.plugins.invokeCommand`.

Upstream files touched: `en.json` only (new keys inside our `overhedge` block). Everything else is in
our task-source files and new files. Not reused: Jira's lane reorder (`useJiraBoardColumnOrder`):
columns keep the source's order.

## Plugin task editing (branch `overhedge/task-detail-edit`)

The detail pane of a plugin task source edits tags, assignees, priority and due date, and reads and
writes comments (made for our ClickUp plugin 0.6.0). The contract is in one place,
`docs/reference/plugin-authoring.md`, "Editing a task"; #26282 has no editing (checked 2026-12-23), so
`fields`, `edit` and the dotted `action` ids are ours. The page sends the feature `detail-edit`.

- `plugin-task-edit-schema.ts`: fields, edit support, operations and their answers.
- `plugin-task-field-editor.ts`: the source's values and the unconfirmed edits are kept apart, so a
  refused edit is only dropped. One queue per field. An answer asked for before an edit was accepted
  gets that edit applied again (`mark` / `rebase`).
- `plugin-task-option-cache.ts` (session cache by scope) and `plugin-task-comment-thread.ts` (pages,
  sending, drafts kept per task in memory).
- An accepted edit changes the list row in place; nothing is fetched. The pane stays open when its task
  leaves the list (an unassigned task in "Assigned to me"), so a comment being written is not lost.
- The body paints before the controls (`useDeferredValue`), and a picker mounts on its first press
  (`PluginTaskOverlayButton`): closed Radix roots doubled the detail's first render.
- Fixtures: `pnpm fixtures:shot 'task-page/plugin-sources/PluginTaskDetailPane*' --theme both`.

Upstream files touched: `month-calendar.tsx` (`unset`, for a date not picked yet: 5 lines), `en.json`
(keys inside our `overhedge` block) and `plugin-authoring.md`.

## Plugin chat send (former branch `overhedge/chat-send`)

A plugin with the `chat:send` capability can list the open Orca chats (native chats, not terminal
agents) on this computer and on paired Orca servers, and send a message into one, as the person
would type it. Made for our ClickUp plugin's "Send to chat" (a short prepared text with the task
link, into a chat the person picks). Upstream has no plugin method that sends into an existing
chat: `agent.launch`/`workspace.create` start a new agent, `agent.resume` takes no prompt, and
`terminal.sendText` types into terminals (which native chats are not).

- `chat.list({ hostId? })` -> `{ chats: [{ chatId, hostId, hostLabel, agent, title, workspace,
  project, state, updatedAt }], unreachableHostIds, truncated }`. Rows come from the runtime's
  `agent.list` (what `orca agent list` reads), only `kind: chat`, with the chat session id taken from
  the pane key; the last reply is dropped. Paired servers are the runtime environments the desktop
  has saved (`listEnvironments`), minus ones the person disconnected in Orca; each is asked with
  `agent.list` and its rows (which it answers as `local`) are re-addressed to `runtime:<environmentId>`.
- `chat.send({ chatId, hostId, text })` -> `{ status: sent|queued }`. The chat must be in that
  host's listing now (never a closed chat, which a send would reopen, a terminal agent, or a new
  chat), and a remote host must be one the desktop has saved. It reads the chat's fence with
  `agentSession.history` and sends `agentSession.send` with `delivery: 'queue-if-active'` and a
  text-only user body, the same calls the chat composer makes (operation id in the host's
  `<ms>-<hex>` form). Text: at most 4000 characters, lines of plain text (no control, bidi or invisible characters), and not starting with `/` (a chat runs
  that as a command, ours included).
- Local calls run in process (`pluginRuntimeRpc`, the CLI's identity; the send through
  `pluginHostEffect`, so approval is re-checked right before it and the plugin is recorded as
  the caller). Paired-server calls use `callRuntimeEnvironment`, the transport the desktop window
  uses for that server's chats (`runtimeEnvironments:call`), and are refused for a server the person
  disconnected in Orca. Desktop only: headless serve has no paired transport.
- No confirmation dialog: the plugin's own preview is the confirmation. `services.confirm` is there
  if one is wanted later. Every send is in the plugin audit log (host, chat id, length).
- Fork-only methods at the current host API minor (10), so no upstream minor is claimed; the
  capability's `since` is 1.4.273. A plugin guards with `orca.host.has('chat.send')`. A manifest
  that asks for `chat:send` does not install on stock Orca (closed capability list).

Upstream files touched: `plugin-capabilities.ts` (kind, since, description: 4 lines),
`plugin-capability-reach.ts` (1), `plugin-host-api-worker-actions.ts` (2),
`plugin-host-method-bindings.ts` (2), `plugin-host-methods.ts` (audit summary, 2), plus the
regenerated plugin reference docs and typings. Everything else is in new files:
`src/shared/plugins/workers/plugin-host-api-chat.ts`,
`src/shared/plugins/capabilities/plugin-chat-send-capability.ts` and
`src/main/plugins/workers/host-api/plugin-{host-chat-bindings,chat-projection,chat-paired-runtime}.ts`.

## Plugin projects on paired servers

Upstream's `project.list` and `workspace.create` read and write this computer's runtime only
(`repo.list` / `worktree.create` in process), so a desktop paired with an Orca server never showed
the server's projects to a plugin: our ClickUp plugin's "Start <agent>" menu listed only "(this
computer)" projects. In the desktop app (`services.desktop`):

- `project.list` adds each paired server's own projects (its `repo.list`, rows it keeps for its own
  SSH hosts left out) after this computer's, with `hostId: runtime:<environmentId>` and the
  server's name as `hostLabel`. A server that does not answer within 8 s is named in
  `unreachableHostIds`; the list still answers. Paired servers are the environments the desktop
  has saved minus ones the person disconnected, the same set and transport as `chat.list`
  (`plugin-chat-paired-runtime.ts`), with background calls (a listing does not wake an idle host).
- `workspace.create` with such a `hostId`, when this computer's catalog has no row of that project
  for that host, runs on the server: the calls `orca worktree create --agent` makes there
  (`worktree.list` for a free name, then `agent.launch` with a `create-worktree` target, or
  `worktree.create` without an agent), never `run`, an approved setup hash or a startup command.
  It is made in the background; `open: true` is refused (the server has no window to show it).
  Approval is re-checked right before the write. The returned `workspaceId` and `terminalId` are
  the server's.
- `agents.list({ workspaceId, hostId })` with a paired server's `hostId` reads that server's
  `agent.list` for the workspace (a background poll); `terminalId` is null there (the server's
  terminals are not this computer's). Without `hostId`, or with `local`, it is upstream's.
- Not covered: this computer's `workspace.list` and agent events (`agent.status.changed`) still
  report this computer only, so a plugin follows a server run by polling `agents.list`.

Upstream files touched: `plugin-host-workspace-method-bindings.ts` (`project.list`, 3 lines),
`plugin-host-workspace-create-bindings.ts` (4 lines), `plugin-host-method-bindings.ts`
(`agents.list`, 5 lines), `plugin-host-api-workspace-methods.ts` (two optional result fields,
summary), `plugin-host-api-panel-methods.ts` (optional `hostId` param), plus the regenerated plugin reference docs and typings. The rest
is in `src/main/plugins/workers/host-api/plugin-host-paired-projects.ts`.

## Arguments of our commands (former branch `overhedge/slash-args`)

UI chats (desktop composer; mobile shows the rows as before, without values):

- `/orca-account ` lists the managed Claude accounts of the host the chat runs on (a server chat:
  the server's accounts), by email (by id when two share an email), each with its short id; the
  chat's pinned account is marked `current` (an unpinned chat: its global account `global`, and
  `auto` `current`), then `auto`. `/orca-migrate ` the same, then `--with-workers`. `/rc ` and
  `/remote-control ` offer `on [name]`, `off`, `status` (the `on` row says any other word is a
  session name). Typing filters; Tab, Enter or a click inserts the value and a space; a fully
  typed value or a word matching nothing closes the menu, so Enter sends. Enter on the
  `/orca-migrate` row completes it instead of sending the bare (usage-only) command.
- How: the host puts the values on its catalog rows as `orcaArguments` (`{ positions, required }`;
  `withOrcaAccountCommands` in `claude-chat-account-slash.ts` with
  `claude-chat-account-slash-choices.ts`, per chat and recomputed on every catalog read, i.e. each
  time the menu opens; `CLAUDE_REMOTE_CONTROL_SLASH_COMMANDS` for `/rc`). The composer reads them
  in `src/shared/native-chat/input/composer/orca-command-arguments.ts`. Upstream has no
  argument completion (only `argumentHint` text); the extra wire field passes through unchanged
  (no schema), older clients ignore it.
- Upstream files touched (one hook each): `native-chat-slash-commands.ts`
  (`sessionSlashCommandSuggestions` keeps the field), `use-native-chat-picker-state.ts` (imports
  `deriveComposerAutocompleteWithOrcaArguments` under upstream's name, which tries ours first),
  `use-native-chat-picker-completion.ts` (`completeItem` applies our value), `use-native-chat-composer-command-picker.ts`
  (`interceptPick`: Enter on a row that needs an argument completes it),
  `structured-agent-session-command-reads.ts` (passes the chat's choices). Tests:
  `orca-command-arguments.test.ts`, `claude-chat-account-slash-choices.test.ts`, a case in
  `claude-remote-control.test.ts`.

Terminal Claude (`claude` in an Orca terminal pane):

- `/orca-account [<account>|auto]` and `/orca-migrate <account>|auto [--with-workers]` are Claude
  Code custom commands (Claude Code completes the name and shows `argument-hint`; it has no value
  completion). Without arguments Claude runs `orca account list --agent claude` and
  `orca account migrate --unpin --chat "terminal:$ORCA_PANE_KEY" --dry-run` and lists the
  accounts with this pane's pin; with an account it runs
  `orca account migrate --to <account> --chat "terminal:$ORCA_PANE_KEY"` (`--unpin` for `auto`;
  `--with-workers "terminal:$ORCA_PANE_KEY"` for `/orca-migrate ... --with-workers`), via
  `${ORCA_CLI_COMMAND:-orca}`. The pin takes effect at the next Claude start in the pane; Claude
  relays Orca's "type /exit, then run ..." line, or `--restart` from another terminal. It never
  restarts its own pane (that would wait on its own turn).
- Installed by account setup on every Claude launch Orca routes (`shareClaudeProfileHistory` ->
  `installOrcaClaudeCommands`, `claude-profile-orca-commands.ts`): it writes
  `<default home>/commands/orca-account.md` and `orca-migrate.md` (`~/.claude`, or the user's
  CLAUDE_CONFIG_DIR), and provisioning links that `commands` folder into every managed account
  folder, so System default and every account see them. A file without the
  `orca-managed-command: overhedge` marker is the user's and is never overwritten; Orca's copy is
  rewritten whenever its text changes. Nothing to install by hand on the server.
- Only hosts with managed Claude accounts run account setup, so only they get the files (the
  team server does; the Mac, 2026-11-28, has none, and there the commands would only answer that
  there is nothing to pin). A terminal of a server workspace runs on the server and reads the
  server's `~/.claude/commands`. The Mac's own config folders (`~/.claude-team`,
  `~/.claude-personal`, used by shell aliases, not by Orca) would need a one-time
  `ln -s ~/.claude/commands ~/.claude-team/commands` (same for `~/.claude-personal`) if that Mac
  ever gets managed accounts. POSIX shells only (`${ORCA_CLI_COMMAND:-orca}`); not Windows.
- Shell completion for the `orca` CLI: upstream ships none (no `orca completion`), so nothing to
  register.
- Re-apply after an Orca update: part of the patch. If upstream adds its own argument completion,
  move the values onto it and drop ours.

## Chat mentions of open chats (former branch `overhedge/chat-mentions`)

Built 2026-11-28 (research notes: `decisions/chat-mentions/` in the founder's workspace).

The `@` menu of a native (structured) chat gets an "Open chats" group after the room's bots and
before the files: every open chat and agent terminal on this computer and, for a chat on this
computer, on each paired Orca server (a chat on a server lists only that server's: mail from there
reaches no other host). This chat is left out. (Until 1.4.285 upstream's crew agents came first in
the same agent slot and an agent they listed was skipped here; upstream removed them in 1.4.287.)

- Names: a row shows the name the user gave the chat: an Orca rename or `/rename` of a UI chat
  (`conversationNameSource: 'user'`), or a `/rename`/`--name` of a terminal Claude (the session's
  `name` with `nameSource: "user"` in `<claude config>/sessions/<pid>.json`, matched by the session
  id its hooks report). A chat nobody named shows its Orca title, dimmed, still pickable. A name
  shared by several rows gets a muted `workspace · host · agent` suffix (and the start of its id
  if even that repeats); a unique one only notes another host or a non-Claude-chat agent
  (`Codex chat`, `Claude terminal`). Bare `@` shows the first 6 (this host first, named ones
  first, then the most recent); typing matches names by word start, never workspaces, so a file
  path after `@` doesn't pull a chat in.
- `/rename` in a UI chat needed no change: Claude handles the command itself (it emits
  `session_title_changed`; checked on 2.1.332 in stream-json mode), upstream names the Orca chat
  from it with source `user` (`claude-user-rename.ts`), and an Orca rename is pushed to Claude
  with `rename_session` (`structured-agent-session-provider-naming.ts`). So the name is the same in
  this menu, the chat's tab and terminal Claude's native `@session` list.
- On pick, upstream's agent pill (`nativeChatAgentReference`) goes in. Its opaque `hostKey`
  attribute carries `open-chat:{host, on, hostLabel, workspace, kind, agent, peer}`. On send,
  upstream's serializer writes `@name` in the body (clashing labels numbered) and, for an open
  chat, our routing line instead of upstream's:
  `[Orca chat "MAESTRO" (Claude chat in workspace "maestro" on the paired Orca server orca-ide):
  orca_session_id:... -- message it with orca orchestration send --to orca_session_id:... --on
  orca-ide --subject "<topic>" --body "<message>"]`. A terminal is addressed by its `term_...`
  handle (its Orca session id can't be sent to). When the chat is on the same host and a live
  Claude session there carries exactly its user-given name, the line adds `; while its Claude runs
  it is also the Claude Code session "<name>" here, so SendMessage to "<name>" reaches it too`.
  `--on` is the server's saved name when that is a plain, unique word, else its environment id.
- Data: `agent.listOpenChats` (new, read-only, `workspace` permission) answers a host's own rows
  from `worktree.ps`, its session records and the sessions folder (only `<pid>.json`, never the
  `.key` files; read at most every 2 s). The desktop reads this computer's in process and each
  paired server's through its own transport with background calls (no idle host is woken, a
  disconnected one is refused); a server whose Orca predates the method is read with `agent.list`
  (chats only, titles only, footer "runs an older Orca"). Reads start when `@` opens, are cached
  10 s per host, and remote rows appear when they arrive; a muted footer names a host still being
  read or out of reach.

Upstream files touched: `native-chat-composer-room.ts` (since 1.4.287 our open chats fill the
agent slot upstream emptied: rows, pick and menu payload, about 35 lines; the rows' shape, ranking
and status dot are in our `open-chat-agent-mentions.ts`),
`NativeChatComposerPane.tsx` (passes the structured transport, 1 line),
`NativeChatAutocompleteMenus.tsx` (crew/open-chat split, the "Open chats" group, and the empty
text of an agents-only menu reads "No matching files" again, about 8 lines),
`native-chat-agent-reference-send.ts` (our note first, 2 lines), `agent-conversation-methods.ts`
(registers the method, 3 lines), `en.json` (keys in our `overhedge` block), and the regenerated
`rpc-params-catalog.generated.ts`. The rest is in `src/renderer/src/components/native-chat/
open-chat-mentions/`, `src/main/chat-mentions/`, `src/shared/chat-mentions/`,
`src/shared/rpc-contract/open-chat-list-params.ts` and
`src/main/runtime/rpc/methods/agent-conversations/open-chat-list-method.ts`.

Not covered: PTY (terminal-hosted) native chats and the mobile composer have no "Open chats"
group (they don't know their own session and host); delivery to a chat on a paired server goes
through Orca's own `--on` mail, which was not exercised live here (no real chat was messaged).
The server lists names only once its deb carries this change.

## Send to any chat by name (branch `overhedge/chat-route-282`)

Built 2026-11-30 (spec: `decisions/visual-and-routing/routing.md` §2–§4, phase P0).

`orca chat` sends mail to an open chat by the name its user gave it, on this host or on a server
this host has paired, and picks the route itself.

- `orca chat list [--host <h>] [--json]`: every open chat and agent terminal this host can reach,
  per host: name (only a user-given one: `/rename` or an Orca rename; otherwise "(untitled)" and
  the Orca title), workspace, agent kind, and the exact `--to` address. A paired server that does
  not answer within 8 s is listed as out of reach; one with an older Orca is read with
  `agent.list` (titles only).
- `orca chat send --to <address> (--body <text>|--body-file <p|->) [--subject <s>]
  [--type status|question|handoff] [--dry-run] [--json]`. Addresses: `<name>`, `<name>@<host>`,
  `orca_session_id:<id>[@<host>]`, `term_…[@<host>]` (`@local`/`@here` = this host). A name matches
  user-given names exactly, in any case; only when none matches is the Orca title tried (the
  receipt then says so). Several matches never auto-pick: nothing is sent and the candidates are
  listed with `workspace · host · agent` and their exact addresses.
- Routes: a chat on this host → local orchestration mail (`--to orca_session_id:…`/`term_…`); a
  chat on a server this host paired → the existing `--on <env>` peer mail. Any other host (a
  server addressing a Mac, or an unpaired server) is refused with "<host> is not reachable from
  here …"; nothing is sent. `--dry-run` prints the chat, the route and the equivalent
  `orca orchestration send` line. Receipts: `{status, messageId, route, to, command}` with status
  `delivered | held | queued | dry-run`. The body guards are upstream's (≤ 4000 chars, no
  control/bidi characters, no leading `/`).
- `orca chat reply --id <msg> --body …`: a thin wrapper on `orca orchestration reply`.
- Data: `agent.chatDirectory` (new RPC, `workspace` permission, read-only, `{localOnly?}`) answers the
  union of this host's `agent.listOpenChats` rows and each paired server's, with the same paired
  fan-out as the composer's "Open chats" (`listPairedOpenChats`). Background calls: no idle
  server is woken; on the desktop a manually disconnected server is left out.
- The composer's "Open chats" mention line now reads `… -- message it with orca chat send --to
  "<target>[@<host>]" --subject "<topic>" --body "<message>"`. Claude learns the command from a
  model-invocable `/orca-chat` command installed next to `/orca-account` (only `orca chat list` is
  pre-allowed; a send still asks).
- Hides itself on old builds: an old server's CLI has no `orca chat` group; a host whose Orca
  lacks `agent.chatDirectory` makes `orca chat` fail with `method_not_found` and nothing is sent.

Files: `src/cli/chat/` (specs, handlers, list, send + tests), `src/main/chat-routing/`
(`chat-directory.ts` + test), `src/shared/chat-routing/` (address parsing, directory contracts,
resolution/route selection, message guards + tests), `src/shared/rpc-contract/chat-directory-params.ts`,
and the fork files `open-chat-list-method.ts` (registers `agent.chatDirectory`), `open-chat-contracts.ts`,
`open-chat-reference.ts`, `open-chat-mention-rows.tsx`, `claude-profile-orca-commands.ts`.

Upstream files touched: `src/cli/dispatch/handler-group-manifest.ts` (import + group, 2 lines),
`src/cli/specs/index.ts` (import + spread, 2 lines),
`src/shared/rpc-contract/rpc-params-catalog.generated.ts` (generated by `pnpm generate:rpc-params-catalog`:
import + `agent.chatDirectory` entry, 2 lines; regenerate rather than hand-merge on a re-port).

Not yet (later phases): the desktop hub relay and the per-(sender, recipient) rate limit of
routing.md §2.5 (TODO in `chat-send.ts`). Server → Mac chats: see the next section. A name containing `@` must be addressed by its `orca_session_id:`.
Outside any Orca chat or terminal (a script such as the server's `deploy.sh`, cron, a plain ssh
shell) `orca chat send` sends with no sender instead of guessing a terminal from the working
directory, and only `--type status` (nobody could answer a question); `src/cli/chat/chat-sender.ts`,
tests `chat-sender.test.ts` and `src/main/chat-routing/chat-send-no-sender.test.ts`. Until build 60
it failed there with `no_active_sender_terminal`, which is why deploy.sh's restart notices and
re-arm nudges for the lead chats never went (2026-12-06); deploy-leads.sh now logs the CLI's reason
and counts what really went.
Not tested live: the installed app has no `orca chat` yet, so the coverage is unit tests (address
parsing, name resolution and ambiguity, route selection with mock transports, dry-run output, the
mention line); no real chat was messaged.

## Server → Mac chat delivery (branch `overhedge/server-to-mac`)

**Grant table (since the build after 60).** Upstream 1.4.291 (#57091) removed the per-bot
allowance API this grant lived in, so build 60 hid the feature. It is back on the fork's own table,
same narrow scope ("chats on server X may message chats here", never upstream's per-server switch
that lets X's agents message every bot):

- `src/main/chat-routing/overhedge-chat-grants-sql.ts`: `overhedge_chat_grants (server_key, kind
  'chats'|'relay', target_environment_id, environment_id, allowed, updated_at)`, key `(server_key,
  kind, target_environment_id)`; and `overhedge_hub_relay_cards` (see the hub relay). Created with
  `CREATE ... IF NOT EXISTS` at every open, no schema version change, no data moved (0 rows existed).
- `src/main/chat-routing/overhedge-grants.ts`: the store behind the seam (`isAllowed`, `set`,
  `list`); `client-chat-grant.ts` and the hub relay call only it. `HIDDEN_STORE` is the switch back
  to build 60's behaviour (allows nothing, refuses writes); the flags in
  `src/shared/chat-routing/overhedge-hidden-features.ts` are `false` (set one to unregister that
  feature's RPCs and, for chat mail, the Cmd+J entry).
- Upstream store slots (`src/main/runtime/orchestration/db/federation/paired-server-asks-store.ts`,
  +1 import line, the rest inline in existing lines, via `OVERHEDGE_STORE_SLOTS`): our schema is
  appended to `PAIRED_SERVER_ASKS_SCHEMA_SQL`; both tables join `ROUTED_TABLES`, so they go with
  the pairing (`forgetServerRoute`, removed-route retirement) as upstream's own rows do; every grant
  row (on or off, as the old allowance rows) is a reason for the pull loop in
  `PAIRED_SERVER_ASK_ENVIRONMENTS_SQL` and `PAIRED_SERVER_ASK_WANTS_SQL`, so the server hears a change
  within a pull. Tests: `overhedge-grants.test.ts` (scope, no upstream row written, pull-loop
  reason, survives a reopen, goes with the pairing), the re-enabled round trip in
  `client-chat-round-trip.test.ts`; `client-chat-import.test.ts` keeps the hidden case on
  `HIDDEN_STORE`.
- RPCs registered again (`agent.serverChatMail`, `agent.setServerChatMail`), refused to a shared
  agent's teammates (`teammate-method-classes.json`, `refused`), in the RPC params catalog.
- Defensive migration filter (upstream file, one-line slots):
  `src/main/runtime/orchestration/db/federation/paired-server-access-migration.ts` +4 -3: import,
  and `${notOverhedgeGrant(...)}` appended to the access insert's WHERE, its latest-row subquery's
  WHERE and the card admit's WHERE (`src/main/chat-routing/overhedge-reserved-grant-sql.ts`: `AND
  bot_id <> 'overhedge:chats' AND bot_id NOT LIKE 'hub-relay:%'`). Test:
  `overhedge-reserved-grant-sql.test.ts` seeds such rows (and pending cards) in a pre-291 database
  and asserts no `paired_server_access` row and no admitted card, while a real bot grant on the same
  server still carries over from its own row.

Built 2026-11-30 (spec: `decisions/visual-and-routing/routing.md` §2.2 case 3 and §4 P1).

A chat on a paired server can now message a chat on the desktop that pulls from it, and the reply
comes back. No new port or listener: the server still never dials the desktop; the item waits in
the server's relay queue and the desktop takes it on its pull, as it already does for bot asks.

**How to use.**

1. On the Mac, once per server: Cmd+J "Let chats on paired servers message chats here…", switch
   the server on. Only a person can do this (upstream's `isPersonCaller`: the desktop window, a
   phone, a paired window; never an agent or the `orca` CLI). Off again stops it at the next pull.
2. On the server: `orca chat list` now lists the Mac as a host, `Alice's Mac (paired computer,
   connected, --on-client <installation id>)`, with its open chats; `orca chat send --to
   "<name>@<Mac name>"` (or `--to <name>`, or `orca_session_id:…@<installation id>`) picks the new
   route by itself. The equivalent upstream line is `orca orchestration send --on-client <id> --to
   orca_session_id:… --subject … --body …`.
3. The Mac chat gets ordinary orchestration mail: sender `<chat> on <server>` with upstream's
   sender card, and it answers with `orca orchestration reply --id <msg>` (or `orca chat reply`);
   the reply lands in the sending server chat.

**Behaviour.**

- Roster: on each pull (`clientAsks`) the desktop adds `chats: {allowed, rows}`: `allowed` says
  whether a person allowed this server; `rows` (at most 200, newest first, only `orca_session_id:`
  / `term_` addresses, no repo or local-only fields) only when allowed. The rows are read in the
  background from `agent.listOpenChats` (at most every 10 s), so a new chat shows within a pull or
  two. An older desktop omits the field; a malformed one is dropped, never the pull.
- Server side: the last roster per (device, installation) is kept in memory, also after the
  desktop disconnects (until 24 h after its last pull; a server restart forgets it).
  `agent.chatDirectory` lists each such desktop (`hostId: client:<installation id>`, `client:
  {onClient, connected, capable, allowed}`).
- Sending (`--on-client` with an `orca_session_id:`/`term_` `--to`): upstream's `sendClientAsk`
  builds and queues the `client_ask` exactly as for a bot; our `requireClientForAsk` only chooses
  the computer. Refused before anything is queued (`effectsApplied: false`): a desktop whose Orca
  names no chats ("can't take mail for its chats (it predates this route)"), one where nobody
  allowed this server (`forbidden`, names the Cmd+J action), a chat it did not list as open. A bot
  `--to` is untouched (still fails at once while the desktop is away).
- Away desktop: chat mail is queued anyway (the relay queue already persists until acked) and the
  receipt carries `queued: {reason, expiresAt}`; `orca chat send` reports `Queued: … delivered
  when it connects`. After 24 h unacked it is dropped and the sender gets one "Not delivered"
  mail. The expiry is a deadline timer armed for the oldest waiting item (stops when none waits).
  Mail to a connected desktop is also reported `queued` (it waits for the next pull, seconds).
- Desktop import (`importPairedServerItem` → our `importPairedServerChatItem`): mail for a chat
  from an allowed server is stored with upstream's `storePeerMailForAgent` on the conversation the
  server opened (role `peer`), so the chat is woken like any mail, and its reply goes back through
  upstream's `queuePeerMailReply` → `peerMailReturn` (the path bot replies use). From a server not
  allowed, or for a chat that is gone, it is declined with upstream's "Declined on <machine>"
  notice. A replayed pull stores nothing twice (message id). A store error that is not a refusal
  holds the conversation and retries.
- Allowance store (until 1.4.287): upstream's `paired_server_allowances` row with the reserved id
  `overhedge:chats`. Build 60: hidden. Since: `overhedge_chat_grants` (above). Unlike 287 a re-pair
  does not carry the grant over (291 retires a removed pairing's rows); allow it again.
- RPCs (desktop): `agent.serverChatMail` → `{servers: [{environmentId, name, allowed}],
  canChange}`; `agent.setServerChatMail {environmentId, allowed}` (person only). The dialog says
  "This Orca cannot do this yet" on `method_not_found`.

**Files.** `src/main/chat-routing/` `client-chat-ask.ts` (server: route choice, queued receipt,
expiry), `client-chat-roster.ts` (desktop roster params; server roster store),
`client-chat-directory.ts`, `client-chat-import.ts` (desktop import), `client-chat-grant.ts`,
tests `client-chat-ask.test.ts`, `client-chat-import.test.ts`, `client-chat-round-trip.test.ts`
(both sides with the real pull loop); `src/shared/chat-routing/client-chat-roster-contract.ts`,
`server-chat-mail-contract.ts`; `src/main/runtime/rpc/methods/agent-conversations/
server-chat-mail-method.ts`; `src/renderer/src/components/overhedge/server-chat-mail/` (dialog,
client, Cmd+J action). Fork files changed: `chat-route.ts`, `chat-directory-contracts.ts`,
`chat-directory.ts`, `open-chat-list-method.ts` (exports `readLocalOpenChats`, registers the two
RPCs, adds the desktops to `agent.chatDirectory`), `src/cli/chat/{chat-send,chat-list,
chat-commands}.ts` (+ tests), `overhedge-quick-actions.ts`, `OverhedgeSendToChatDialogHost.tsx`
(mounts the dialog), `send-to-chat-view-model.ts` (the "remote chat" reason names this route).

Upstream files touched:

- `src/main/runtime/rpc/methods/orchestration/messaging/client-ask-send.ts`: import, the `to`
  check's message names chat addresses, `requireListeningClient` → `requireClientForAsk`, the
  receipt spreads `clientChatQueuedReceipt` (≈8 lines; `requireListeningClient` import becomes
  type-only).
- `src/main/runtime/orchestration/federation/paired-server-asks/paired-server-ask-import.ts`:
  import (as `chatItem`) + one `if (await chatItem(…, declinePairedServerAsk)) return` before
  `decideAsk` (4 lines; since 1.4.291 the decline function is passed, not a lambda, to stay
  within the 300-line cap).
- `paired-server-asks-loop.ts`: no longer touched since 1.4.291. The roster rides the pull params
  through `src/main/chat-routing/peer-mail-relay-hooks.ts` (`pairedServerPullParams`), which
  `peer-mail-relay.ts` calls instead of upstream's (see "Chat send limits and hub relay").
- `src/main/runtime/orchestration/federation/client-asks/client-ask-listeners.ts`: import + one
  `noteClientChatRoster(owner, caller, pull)` in `clientAskPullStarted` (2 lines).
- `src/shared/rpc-contract/orchestration/orchestration-peer-mail-params.ts`: import + the optional
  `chats` field of `PeerMailClientAsksPull` (≈4 lines).
- `src/shared/rpc-contract/rpc-params-catalog.generated.ts` (regenerate, don't hand-merge) and
  `en.json` (keys in our `overhedge.serverChatMail` block, one changed `sendToChat.remoteChat`).

Re-port watch: upstream may widen `--on-client` to chats itself, or rework `sendClientAsk` /
`importPairedServerItem`; check these hooks on every port.

Not done / not verified: the Send to chat picker still sends only from a chat on this computer (a
server chat → Mac chat send from the picker needs the server's `agent.sendToChat` to accept a
paired person window and an `onClient` target; its reason text now points to `orca chat send`);
`agent.sendToChat` itself has no `onClient`. No live run: covered by unit and two-sided tests with
the real pull loop and real databases; no real chat was messaged. The server forgets a desktop's
roster on restart (mail already queued still reaches it when it reconnects; an away desktop is
"offline" again until it pulls). A removed paired computer may still be listed as away (with its
mail expiring) for up to 24 h.

## Account pill and usage-limit "Move this chat to" (branch `overhedge/account-pill`)

Built 2026-11-30 (spec: `decisions/visual-and-routing/features-ui.md` P0 items 1 and 2, wording
from `ux-codex.md` §§2-3).

- **Account pill** (Claude chats only, in the chat pane header before the chat settings button): a
  compact pill with the account's short name (the user's account name, else the part before `@`;
  same-named accounts get their short id). Tooltip: the full label and why — "Pinned to this
  chat", "From coordinator" or "Follows host default" — plus "switches at next message" while the
  running Claude still uses another account, and a warning when the chat's pin names an account
  this host no longer has. Click opens a menu: every managed account with upstream's usage gauge
  (`AccountUsageGauge` fed by `useAccountOwnerUsage` / `fetchInactiveClaudeAccountUsage`), a check
  on the current one; "Use this account" pins this chat, "Follow host default" unpins it; a
  "Coordinator and workers" checkbox only on a coordinator (unticked by default, so a coordinator's
  change leaves its workers alone unless ticked); and a footer link "Move chats to another
  account…" shown only while the Move dialog is registered (`move-chats-dialog-bridge.ts`, a no-op
  without it). Actions run `accounts.migrateClaudeChats` (the operation behind `/orca-account` and
  `/orca-migrate --with-workers`) with a `toast.loading` replaced by success/error under the same
  id, then every pill and menu of that host re-reads. A client without `accounts-admin` sees the
  rows but cannot pick them.
- **Usage-limit row**: on a Claude chat that hit its limit, upstream's host-wide "Switch account"
  is replaced by "Move this chat to ▾": the same account list with gauges; picking one pins this
  chat to it and continues the chat there. Upstream's host-wide switcher stays as the menu's last
  item ("Switch for the whole host…"). Until the read answers, on an older host or without managed
  accounts, upstream's control shows as it is.
- **Data**: `accounts.claudeChatAccounts({ chatIds })` (new, read-only, `workspace` permission) →
  `{ accounts: [{id, label, shortId}], chats: [{chatId, accountId, source: 'pin'|'coordinator'|
  'global', stalePinId?, runningAccountId?, workers?}], canChange }`, built from
  `claudeChatAccount()` and the pin store (`claude-chat-account-view.ts`). Every call goes to the
  chat's own host (a server chat asks the server). A host that answers `method_not_found` hides
  the pill and keeps upstream's limit control, and is not asked again in that window.
- Files: `src/renderer/src/components/overhedge/chat-header/OverhedgeChatHeaderControls.tsx` (the
  shared header slot), `src/renderer/src/components/overhedge/chat-account/*`,
  `src/main/claude-accounts/chat-pins/claude-chat-account-view.ts`,
  `src/shared/claude-accounts/claude-chat-accounts-view.ts`,
  `src/shared/rpc-contract/claude-chat-accounts-params.ts`, the method in our
  `claude-chat-account-rpc.ts`. Tests: `claude-chat-account-view.test.ts`,
  `claude-chat-account-rpc.test.ts`, `claude-chat-account-view-model.test.ts`,
  `claude-chat-account-client.test.ts`.

Upstream files touched: `NativeChatPaneHeader.tsx` (the header slot, 2 lines: import and element),
`NativeChatUsageLimitActions.tsx` (the limit hook, 2 lines: import and one assignment), `en.json`
(keys under `overhedge.chatAccount`), `rpc-params-catalog.generated.ts` (generated, 2 lines:
re-run `pnpm generate:rpc-params-catalog` after a port instead of hand-merging).

Not covered: the terminal-pane badge, sidebar badges and the Settings list (P2); the Move dialog
itself (another branch); no live run against real chats.

## Account rules: flexible Claude account switching (branch `overhedge/account-rules`)

Built 2026-12-21 (plan: `decisions/account-switching/plan.md` phases 1-4, causes from
`stage0-report.md`).

- **Rules.** A chat (or `default`, every chat on the host) gets rules: on a limit (5h, weekly or
  any), at a time (once) or on a cron, or when an account's 5h/weekly usage reaches N%. Each rule
  moves the chat to a named account (then its fallbacks, in order) or to `next`: the next account
  in the host's account order. Stored in `chat-account-rules.json` beside `chat-account-pins.json`
  (atomic write, a corrupt file is set aside), with the last 200 switch events.
- **CLI.** `orca account rule add|list|rm|settings [--json]` (in the overhedge chat group).
  `--chat` takes an Orca session id, `terminal:<pane>` or `default`. Limit and usage rules replace
  the chat's earlier rule of that kind. Claude gets a model-invocable `/orca-account-rule` command
  that turns plain words into that call for its own chat id (`ORCA_AGENT_SESSION_ID`, or
  `terminal:$ORCA_PANE_KEY`), and refuses messages marked "via team access".
- **Cause A** (a cut was dropped unless the chat ran on the host-selected account) and **cause B**
  (pinned chats never moved): the engine sees every limit cut through one slot in upstream's
  `noteLimitReached` and every terminal turn end through one slot in `TerminalUsageLimit`. A chat
  with a rule, or a pinned chat / a chat on another account than the host's while "Move pinned
  chats on a limit" allows it (`auto`: when automatic switching is on), is re-pinned with
  `runClaudeChatMigrationWithRestarts` and its stopped turn continued on the new account.
- **Safety of automatic switches**: a usage rule never picks an account already at its own
  threshold (no bouncing between spent accounts); the rules' own 4-minute usage reads count when
  a target is chosen; a switch is dropped when the chat's pin or the host selection changed while
  it was being decided (a manual move wins); an unpinned Claude terminal that still runs counts
  as on the host selection, so its time and cron rules fire.
- **Times**: stored and sent as epoch ms; `--json` and mail keep UTC; the pill, the desktop
  notification and plain CLI output show the viewer's local time; chat lines name no clock time
  ("resets in 2h 05m").
- **Extra usage on**: a chat on an account at 100% of its 5h window (open turn in the last 30
  min) moves as if limited.
- **Gate** (`account-switch-gate.ts`): the target's non-Orca hooks must be a superset of the
  current account's (per event, by entry; a hook's script must exist unless guarded with
  `test -f`), plus an optional allow-list. Applies to the pill, `/orca-account`, `orca account
  migrate` and every automatic switch. A refusal names what is missing and changes nothing.
- **Timers.** A restart drops Claude's session crons and wakeups. Live `CronCreate` jobs (not
  deleted, not expired, recurring under 7 days) and the newest pending `ScheduleWakeup` are read
  from the transcript and replayed in the continue message (a time, cron or usage switch has no
  continue message: it sends its own, with an upstream-form operation id, since the host refuses
  any other as `operationIdInvalid`; live check of build 89 found the replay of a time switch
  refused that way); when they cannot be, the notice says "N timers were lost".
- **Notices.** Every switch or refused switch writes a line in the chat, a desktop notification
  (renderer `OverhedgeAccountSwitchAlerts`, reads this Mac and each connected paired server once a
  minute; setting "Desktop notification on a switch") and, per "Mail chats on an automatic switch"
  (default: coordinators only, i.e. chats with workers), orchestration mail to the chat itself.
- **UI.** The Account pill menu has a Rules section (this chat's rules and the host defaults, each
  cancels on click, the last switch) and a "Switch settings" submenu. Hidden on a host that
  answers `method_not_found`.
- **Security.** `accounts.claudeAccountRuleAdd|Remove|Settings` need `accounts-admin` and are
  `not-shared`; they are in `teammate-method-classes.json` "refused", so teammates and team access
  keys can never change rules or switch accounts (`account-rules-access.test.ts`). Reads
  (`accounts.claudeAccountRules`) need `workspace`.
- Files: `src/main/claude-accounts/account-rules/*` (engine, triggers, actions, store, gate,
  target, timers, run, slots),
  `src/main/runtime/rpc/methods/accounts/claude-account-rules-rpc*.ts`,
  `claude-chat-account-deps.ts`, `src/shared/claude-accounts/claude-account-rules.ts`,
  `src/shared/rpc-contract/claude-account-rules-params.ts`, `src/cli/accounts/account-rule*.ts`,
  `src/renderer/src/components/overhedge/chat-account/{ClaudeChatAccountRulesSection.tsx,
  claude-account-rules-client.ts,OverhedgeAccountSwitchAlerts.tsx}`.
- Upstream files touched (slots only, all additions):
  `structured-agent-session-usage-limit-continue.ts` +3,
  `terminal-usage-limit.ts` +2, `deferred-external-conversations.ts` +2 (hands over the
  runtime), `shared-runtime-construction.ts` +2 (starts the 60 s tick right after the app's
  runtime is built; since 1.4.319, so a runtime a test builds under fake timers leaves no interval
  behind, which upstream's `session-tabs-inventory-stream.performance.test.ts` checks),
  `teammate-method-classes.json` +4, `AppBackgroundServices.tsx` +2,
  `rpc-params-catalog.generated.ts` +10 (generated), `en.json` +19 (keys).
  Ratchet rows (`# overhedge fork:`): `config/recurring-timer-baseline.txt` +2 (the engine's
  60 s tick and the switch notifications' minute read).

## Send to chat (branch `overhedge/send-picker`)

Built 2026-11-30 (spec: `decisions/visual-and-routing/features-ui.md` §3.5.1 and `ux-codex.md`).

**How to use.** In a native (structured) chat on this computer: the header's send icon (focused
pane), the chat's `⋯` menu "Send to chat…" or Cmd+J "Send to chat…" (the active chat). (A crew
row's "Send message…" went with upstream's disabled Crew UI in 1.4.287; it was never shown.) Pick a chat (type to fuzzy-search names, then
workspace/host/agent; ↑↓, Enter, Esc), choose Message / Question / Handoff, write (at most 4000
characters, counter shown), optionally tick "Include a link to this chat", Send (⌘↵). The toast
says Delivered, Queued (the recipient is running a turn), Held (the delivery gate's reason),
Not sent (the refusal) or Delivery unknown (the answer was lost: the draft stays, and Send again
reuses the request id, so it never mails twice). The draft also survives closing the dialog.

**Picker.** The rows are the same data as the `@` menu's "Open chats" group (the shared cache in
`use-open-chat-mentions.ts`, read as from this computer), grouped by host with this computer
first; the sending chat is left out. A row shows the user-given name (`/rename` or an Orca rename),
else the Orca title (dimmed), else the workspace — never an invented name — with
`workspace · host · agent` and a status dot. A row without a mail address or a paired server with
no `--on` route is listed disabled with the reason. A sending chat on a paired server, an
unresolvable host or no active chat disables Send with the reason (mail must leave from a chat on
this computer). A Claude chat's row also ends in its Claude account (see "Account in the Send to
chat rows" below).

**Delivery** (`agent.sendToChat`, new; `src/main/chat-routing/send-to-chat-mail.ts`):

- Owner only: refused (`forbidden`, nothing sent) unless the caller is this computer's desktop
  window (`caller.kind === 'desktop'`, `clientId === 'desktop-renderer'`, no plugin, no paired
  device, not mobile, owner scope). Agents (the `orca` CLI), plugins, phones and paired servers are
  refused, the probe too, so the controls hide for them.
- The sending chat is verified with upstream's `readActingSessionRecord` (it runs on this host
  and may act now); its `OrchestrationSessionCaller` is built from `resolveOrcaSessionParty` and
  the record's workspace exactly as upstream's settled-worker follow-through builds one. The
  registered `orchestration.send` handler is then run with that caller (its own access check,
  routing, delivery gate and `--on` peer mail apply). No token or caller evidence is made up.
  `from` is the chat's own mailbox, so a reply lands in that chat.
- Kind → mail type: Message → `status`, Question → `question`, Handoff → `handoff`. Subject
  "Message/Question/Handoff from the user"; the body's first line is
  `Written by the user in Orca, via chat "<name>"`, then the message, then (if ticked) a note
  with the sending chat's address. Same text guards as plugin `chat.send` (no leading `/`,
  printable, ≤ 4000).
- Idempotent per `(from, requestId)` for 15 minutes in memory; a refusal that applied nothing
  frees the id.
- `{ probe: true }` answers `{ probe: true }` and sends nothing; every control hides on
  `method_not_found` (an older Orca) or a refusal.

**Files.** `src/renderer/src/components/overhedge/send-to-chat/` (dialog, host, menu items, header
button, view model, send adapter, store, tests), `src/renderer/src/components/overhedge/chat-header/`
(`OverhedgeChatHeaderControls.tsx`, `OverhedgeChatPaneMenuItems.tsx`: shared fork slots),
`src/renderer/src/components/cmd-j/overhedge-quick-actions.ts`,
`src/main/chat-routing/send-to-chat-mail.ts` (+ test),
`src/main/runtime/rpc/methods/agent-conversations/send-to-chat-method.ts` (+ test),
`src/shared/chat-mentions/send-to-chat-contract.ts`; `use-open-chat-mentions.ts` (ours) exports
its snapshot hook.

Upstream files touched: `NativeChatPaneHeader.tsx` (header slot, 2 lines),
`NativeChatStructuredPaneMenuItems.tsx` (menu slot, 2 lines),
`cmd-j/quick-actions.ts` (spread, 2 lines), `AppNotificationCards.tsx` (mounts the dialog host once,
2 lines; `AppRootSurfaces.tsx` is at its 400-line cap),
`agent-conversation-methods.ts` (registers the method, 3 lines), `en.json` (keys in our
`overhedge` block).

Not verified live: no real chat was messaged; delivery through `--on` to a paired server is
upstream's peer mail path, exercised only by unit tests with a mocked send.

## Account in the Send to chat rows (branch `overhedge/picker-account-live`)

Built 2026-11-30 (spec: `decisions/visual-and-routing/features-ui.md` §3.5.1, the row's
`workspace · host · agent · account`).

**What it does.** Each Claude chat's row in the "Send to chat…" picker ends in the account the
chat runs under, in the Account pill's words: the name the user gave the account, else the part of
its email before `@`, or "System default". "—" when the chat's host cannot tell (a terminal Claude,
whose pane maps to no structured chat, or a chat the host did not report). The segment is left out
for other agents, while a host's read is pending or failed, for a host with no managed Claude
accounts (as the pill hides there), and on a host whose Orca predates `accounts.claudeChatAccounts`
(`method_not_found`, remembered per host, like the pill). The picker's search also matches it, so
typing an account name finds that account's chats.

**How.** One `accounts.claudeChatAccounts { chatIds }` per listed host (this computer and each
reachable, non-legacy paired server), with the rows' `chatSessionId`s (at most 256, the RPC's cap),
read in the background once per set of chats while the dialog is open. Account names come from the
host's account list (`fetchProviderAccountsSnapshot`, given up after 3 s: the email's local part is
shown then). No new RPC and no server change.

**Files.** `src/renderer/src/components/overhedge/send-to-chat/send-to-chat-accounts.ts` (+ test:
labels, targets, ids), `use-send-to-chat-accounts.ts` (the per-host reads),
`send-to-chat-view-model.ts` (the `account` segment; tests in `send-to-chat-accounts.test.ts`),
`OverhedgeSendToChatDialog.tsx` (1 hook call); `chat-account/claude-chat-account-client.ts`
(`readClaudeChatAccounts` for many chats; `readClaudeChatAccount` now uses it; + tests),
`claude-chat-account-view-model.ts` (`claudeChatAccountShortLabel`).

**Fixtures** (component screenshots: `pnpm fixtures:shot 'overhedge/*' --theme both`):
`overhedge/fixture-support/overhedge-fixture-runtime.ts` (stand-in runtime answers for our RPCs,
open-a-menu helpers), `chat-account/OverhedgeAccountPill.fixture.tsx` (pill closed/stale/long name,
menu open, read-only, limit row closed/open), `remote-control/OverhedgeRemoteControlButton.fixture.tsx`
(off, starting, on with QR, on without a link, error, no Claude, unreachable, the `⋯` entry),
`send-to-chat/OverhedgeSendToChat.fixture.tsx` (header button, list, filtered, no chat, compose,
over the limit, every receipt toast), `move-chats/OverhedgeMoveChatsDialog.fixture.tsx` (opened,
preview), `cmd-j/OverhedgeCmdJ.fixture.tsx` (both palette entries). Screenshots and the isolated
live check: `decisions/visual-and-routing/screenshots/` and `live-check.md` (outside the repo).

**Visual fixes found with the fixtures** (fork files only): the Remote Control popover had no
inner padding (upstream's `PopoverContent` adds none; the panel now pads itself); the account pill's
and usage-limit row's menus were `w-80`, which cut account emails to about 14 characters next to the
usage gauge (now `w-96`); the Move dialog's footer said "1 terminals" (now `moveChatsCountsText`:
"1 chat", "2 chats, 1 terminal", a zero part left out; tested).

Upstream files touched: `src/renderer/src/i18n/locales/en.json` (our `overhedge.moveChats` block:
`counts` replaced by `countChat`/`countChats`/`countTerminal`/`countTerminals`, +3 lines).

## Chat header buttons (branch `overhedge/header-buttons`)

Built 2026-12-01 (founder request: the native chat header buttons were too small and looked
glued together).

**What it does.** In the native chat pane header only, every button (upstream hand off, resume in
CLI, split, settings; our account pill, Remote Control, Send to chat) is a 28px target with a 15px
icon, with a 3px gap between buttons, instead of the chromeless 18px-wide strip with 12px icons
and no gap. The account pill keeps its name (it was squeezed to 18px before) and the Remote
Control dot sits inside its own button. Below a 320px-wide pane the row goes back to 24px buttons,
13px icons and a 1px gap, and the pill caps at 72px, so it never runs over the title. The header
is chromeless (a transparent, click-through row over the transcript): its own height grows to
30px; the transcript offset and the find bar still read the pane's 24px, so nothing under it moves.

**How.** One fork stylesheet, `src/renderer/src/assets/overhedge.css`, scoped to a pane title bar
holding our slot's hidden marker `[data-overhedge-chat-header]` (rendered by
`OverhedgeChatHeaderControls`). Terminal title overlays also carry `data-chromeless` and
`data-pane-title-surface`, so the marker is what tells the chat header apart; terminal titles are
untouched. Every `:has()` is anchored on `.pane-title-bar` (passes `check:has-restyle-scope`).

**Files.** `src/renderer/src/assets/overhedge.css` (new), `chat-header/OverhedgeChatHeaderControls.tsx`
(the marker), `remote-control/OverhedgeRemoteControlButton.tsx` (dot inset 4px),
`chat-header/OverhedgeChatHeader.fixture.tsx` (the whole header row at 720/300/240px; before/after
screenshots in `decisions/visual-and-routing/screenshots/header-*.png`, outside the repo).

Upstream files touched: `src/renderer/src/assets/main.css` (`@import './overhedge.css';`, 1 line).

## Move chats to account dialog (branch `overhedge/move-dialog`)

Built 2026-11-30 (spec: `decisions/visual-and-routing/features-ui.md` §3.3, P1; wording from
`ux-codex.md` §2).

One dialog moves many Claude chats to another managed Claude account (a per-chat pin) or back to
"Follow host default" (unpin), on the host the workspace lives on (this computer, or a paired
server through its runtime target).

- **Open it**: right-click one or more workspaces → "Move Claude chats to account…" (the current
  workspace selection; workspaces on another host than the first one's are left out); Cmd+J →
  "Move Claude chats to account…" (the active workspace). (The crew strip's "Move crew…" button
  went with upstream's disabled Crew UI in 1.4.287; it was never shown. `withWorkersOf` still
  opens the dialog with a coordinator and its workers ticked.) Code opens it with
  `openOverhedgeMoveChatsDialog({ target, workspaceIds?, chatIds?, withWorkersOf? })`
  (`move-chats-open.ts`), the window event `overhedge:open-move-chats` with the same object as
  `detail`, or the account pill's "Move chats to another account…" link, which goes through
  `chat-account/move-chats-dialog-bridge.ts` (the dialog registers there when it mounts).
- **In the dialog**: "To" lists the host's accounts (the status bar's usage gauge beside each on
  this computer; a server's readings are not shown) and "Follow host default". Below, a checkbox
  tree: workspaces, then chats, each coordinator with its workers nested. Chats and coordinators
  start ticked; workers only with "Coordinator and workers" (off by default, so "Follow host
  default" on a coordinator leaves its workers alone). Names are only the user's (`/rename` or an
  Orca rename); a chat nobody named shows Orca's title dimmed, and nothing is made up. Each row
  previews what happens: `from → to` with "at next message" (a UI chat), "restart when idle" (a
  terminal, with "Restart terminal chats when idle" on) or "restart by hand" (with a Copy button
  for the resume command); "Already on …"; or, for an unticked worker on its coordinator's pin,
  "Follows coordinator → …". Footer: counts, "Cancel", "Move N chats".
- **Moving**: one `accounts.migrateClaudeChats { to|unpin, chatIds, restart, yes }` call; a loading
  toast, then "Moved N to … · …" (or "M moved, K not: see the dialog"). Rows that failed or need a
  hand restart stay on screen read-only, with their reason and command.
- **RPC**: `accounts.migrateClaudeChats` gained `inWorkspaces` (worktree ids: every open Claude
  chat and Claude terminal there) and returns `plan` (one row per chat: `chatId, title?,
  orcaTitle?, role, kind, coordinatorId?, workspaceId?, from, to, restart: none|auto|manual,
  included, status, followsCoordinator?, detail?, manualCommand?`; a coordinator's other workers
  come as `included: false` rows) and `accounts` beside the unchanged `lines` and `moved`. The
  CLI (`orca account migrate`) and the slash commands print `lines` only, as before. Previews are
  dry runs (`dryRun: true`) over every listed chat, re-run 200 ms after the destination or the
  restart switch changes; ticks re-run nothing.
- **Old hosts**: a host that answers `method_not_found`, or answers without `plan`, is remembered
  for the app session; the workspace menu item hides for it, Cmd+J reports the
  action unavailable, and the dialog (if already open) says the host runs an older Orca.

Files: `src/main/claude-accounts/chat-pins/claude-chat-account-plan.ts` (plan rows, from the wip
commit), `claude-chat-directory.ts` (workspace and names per chat), `claude-chat-account-current.ts` and
`claude-chat-account-text.ts` (split out of `claude-chat-account-commands.ts`, which re-exports
them, to keep it under the 300-line limit), `claude-chat-account-commands.ts`
and `claude-chat-account-migration.ts` (fork files: `plan`, `accounts`, `inWorkspaces`),
`terminal-restart/claude-terminal-migration.ts` (restart outcomes revise rows),
`src/main/runtime/rpc/methods/accounts/claude-chat-account-rpc.ts` (param, directory, result),
`src/shared/claude-accounts/claude-chat-migration-plan.ts` (wire types),
`src/renderer/src/components/overhedge/move-chats/*` (dialog, tree, destination, data hook,
client, view model, entry points) and `src/renderer/src/components/cmd-j/overhedge-quick-actions.ts`
(fork Cmd+J list; each entry comes from its own fork module). Tests:
`claude-chat-account-plan.test.ts`, `move-chats-view-model.test.ts`.

Upstream files touched: `App.tsx` (mounts the dialog host, 2 lines), `cmd-j/quick-actions.ts`
(`...getOverhedgeQuickActions()`, 2 lines), `WorktreeContextMenuPopup.tsx` (the menu item, 2
lines), `en.json` (keys in our `overhedge.moveChats` block). Fork file touched beyond our own: `claude-terminal-restart-port.ts`
(`worktreeId` on its hook row type, 1 line).

Not verified: the dialog was not rendered or driven live (no screenshots), and no real chat was
moved; the account pill's link is wired through the bridge but that pill lives on another branch.

## Cross-account Claude peers

Claude Code finds its peers in `<CLAUDE_CONFIG_DIR>/sessions/`: one `<pid>.json` per running
session (pid, session id, cwd, name, status, version, inbox socket path) and one
`<pid>.<sha256 of socket path>.key` (a per-session random peer token, mode 600). The inbox sockets
are already shared (`/tmp/cc-socks/<pid>.sock`). Upstream gives each managed account folder
(`~/.config/orca/claude-profiles/<id>/home`) a private `sessions` and, on every launch, removes a
link an earlier build made, so a chat sees only peers under the same account.

- What it touches: `src/main/claude-accounts/profiles/setup/claude-profile-shared-sessions.ts`
  (new) and one call in `claude-profile-history.ts` (`shareClaudeProfileHistory`), which replaces
  upstream's `unlinkSharedSessions`. Test: `claude-profile-shared-sessions.test.ts`; upstream's
  "keeps Claude's live sessions per folder" case is removed from `claude-profile-history.test.ts`.
- Effect: on every Claude launch (chat, terminal, worker, pinned chat, account switch or migrate),
  account setup links `<profile>/sessions` to `~/.claude/sessions` (or the user's own
  CLAUDE_CONFIG_DIR's), the folder System default sessions use, moving the records of running
  sessions there by hard link. Running Claude processes resolve the folder by path, so they follow
  the link without a restart.
- Shared: only that one folder, i.e. the session records and peer keys above. The login
  (`.credentials.json`), `.claude.json`, `daemon*`, `jobs`, `state`, settings and everything else
  stay per folder, as upstream has them.
- Re-apply after an Orca update: part of the patch on `overhedge/main`, so a port carries it (the
  original commits: tag `archive/overhedge/peers`). If upstream changed
  `shareClaudeProfileHistory`, keep its other steps and put the `shareClaudeProfileSessions` call
  where the `sessions` step is. Unchanged in v1.4.273, v1.4.278, v1.4.280, v1.4.282, v1.4.285 and v1.4.287. Drop this change if upstream starts
  sharing `sessions` itself.
- `~/relink-sessions.sh` on the server (a manual workaround that relinks one account's `sessions`) is no longer
  needed with this build; its `sessions.plain-*` / `sessions.bak-*` folders are left alone.

## Claude profile hooks survive a settings sync

On every Claude launch and every Orca start, upstream's account setup syncs each managed account
folder's `settings.json` (`~/.config/orca/claude-profiles/<id>/home/settings.json`) from the
default home (`~/.claude/settings.json`) in `syncClaudeProfileSettings`
(`claude-profile-settings.ts`, since #38219/#56288): each top-level key the default home changed
since the last sync (digests in `<profile>/settings-sync.json`) is copied over whole, and with no
record the default home wins whole. `hooks` is one key, so any change to the default home's hooks
replaced every hook a tool had registered in the profile. 1.4.291 rewrote Orca's own managed hook
commands in `~/.claude/settings.json` (the POSIX exec-drain form), so the build 60 restart
(2026-12-06 20:34:30Z) dropped the eight hooks kit `overhedge_ops` had added to its profile,
40 ms after Orca rewrote the default home. The same merge was in 287 and earlier; it fired only
when the default home's hooks changed, which no earlier Overhedge deploy did after the kit
registered its hooks.

- Fix: `hooks` is merged per entry. The default home's entries win; a profile entry stays unless
  it was synced from the default home before (digests per event in
  `<profile>/settings-sync-hooks.json`) or is one of Orca's managed hooks (stale forms; Orca
  installs the current ones itself). Every other key keeps upstream's behaviour.
- What it touches: `src/main/claude-accounts/profiles/setup/overhedge-profile-hooks.ts` (new) and
  three marked slot lines in upstream's `claude-profile-settings.ts` (the import, the
  `keepProfileOwnHooks(mergeSettings(...))` wrap, `recordProfileSyncedHooks` before upstream's
  record write; since 1.4.319 neither runs in upstream's `resume` sync mode, which keeps the
  profile's settings as they are).
  Two rows in `config/main-blocking-helper-baseline.txt` (the hook record's sync read and write,
  marked `# Overhedge`). Test: `overhedge-profile-hooks.test.ts`.
- Where third-party hooks belong: Claude Code also reads hooks from a project's
  `.claude/settings.json` and `.claude/settings.local.json`, and from enabled plugins
  (`hooks/hooks.json`). Orca never writes a project's settings, so those are out of this sync's
  reach. A plugin is only as safe as the key that enables it: the profile's `enabledPlugins` is
  still a whole top-level key the sync replaces when the default home's changes. The profile's own
  `settings.json` `hooks` is now safe.

## Remote Control button (branch `overhedge/rc-button`)

A Remote Control control in the header of every Claude chat (features-ui.md P0 item 3,
ux-codex.md §3), doing exactly what `/rc` does.

- How to use: the phone icon in a Claude chat's header carries a dot (emerald on, amber turning
  on/off, red error, grey off). Click it: a "Remote Control" switch, a "Session name" field
  prefilled with the chat's title (editable; used when turning on), and once on, the session link
  with Copy and Open and a QR code of it, plus the account the phone must be signed into (the
  chat's acquired account, else its pin, else the host default; only with Orca-managed accounts).
  Failures show inline with Retry. Keyboard: the chat's `⋯` pane menu has "Remote Control", which
  opens the same popover. Works for chats on a paired server (calls go to the chat's own host);
  the control hides itself on a host whose Orca has no `agentSession.remoteControl`
  (`method_not_found`) and in non-Claude chats.
- RPC: `agentSession.remoteControl({ sessionId, action: 'status'|'enable'|'disable', name? })` ->
  `{ state: 'off'|'starting'|'on'|'no-child'|'error', url?, name?, error?, pending?, wanted?,
  account? }`. `enable`/`disable` go through `startRemoteControlCommand`, the step `/rc` now also
  uses: write the chat's status row first, then toggle and revise that row; nothing changes when the
  row cannot be written. The registry's `snapshot()` answers status (toggles in flight count as
  `starting`; the last failure is kept as `error` until the next success).
- Live state: the button re-reads status on open and whenever the chat's transcript gets or
  revises a Remote Control status row (published by the chat view; no new subscription).
- Files (new): `src/shared/rpc-contract/overhedge-remote-control-params.ts`,
  `src/main/native-chat/agent-session-wire/orca-commands/structured-agent-session-remote-control-rpc.ts`
  (+ `.test.ts`), `src/renderer/src/components/overhedge/remote-control/*` (client, view model +
  tests, hooks, `OverhedgeRemoteControlButton`, `OverhedgeRemoteControlMenuItem`),
  `src/renderer/src/components/overhedge/chat-header/OverhedgeChatHeaderControls.tsx` (header
  slot, shared with the Account pill) and `OverhedgeChatPaneMenuItems.tsx` (`⋯` menu slot).
  `src/main/claude/remote-control/claude-remote-control-snapshot.ts` (the status answer).
  Fork files changed: `claude-remote-control-registry.ts` (snapshot, toggling count, lastError),
  `structured-agent-session-remote-control.ts` (`startRemoteControlCommand` split out of `/rc`),
  `claude-chat-account-commands.ts` (`acquiredManagedAccountId` exported, 1 line).
- Upstream files touched (one-line slots/hooks):
  - `src/main/runtime/rpc/methods/structured-sessions/structured-agent-session.ts`: +3 (import,
    comment, spread of `STRUCTURED_AGENT_SESSION_REMOTE_CONTROL_METHODS`), -1 (trailing comma).
  - `src/renderer/src/components/native-chat/pane/actions/NativeChatPaneHeader.tsx`: +2 (import,
    `<OverhedgeChatHeaderControls …/>`; identical to the Account pill branch's lines).
  - `src/renderer/src/components/native-chat/pane/actions/NativeChatStructuredPaneMenuItems.tsx`: +2
    (import, `<OverhedgeChatPaneMenuItems …/>`).
  - `src/renderer/src/components/native-chat/NativeChatStructuredSession.tsx`: +2 (import,
    `useOverhedgeRemoteControlRowWatch(...)`).
  - `src/renderer/src/i18n/locales/en.json`: +22 (`overhedge.remoteControl.*` strings).
  - `src/shared/rpc-contract/rpc-params-catalog.generated.ts`: +2, from
    `pnpm generate:rpc-params-catalog` (rerun it after a port instead of merging by hand).
- QR code: the `qrcode` package upstream already ships (mobile page), so no lockfile change.

## Chat send limits and hub relay (branch `overhedge/hub-relay`)

**Hub relay: back on the fork's own grant table and card** (hidden in build 60, 1.4.291, whose
#57091 removed the per-bot allowance store its (A -> B) grant lived in and turned the held card into
a per-server prompt meaning "A's agents may message every bot here"):

- The (A -> B) grant is a kind 'relay' row of `overhedge_chat_grants` (target B), through
  `overhedge-grants.ts`. A relay without it waits in `overhedge_hub_relay_cards`
  (`hub-relay-card-store.ts`), never in `paired_server_asks` as a card, so upstream's prompt,
  `admitPairedServerCardsOf` (A's switch turned on) and the 291 migration never see it. An answered
  card goes into `paired_server_asks` as an `admit` row under `hub-relay:<B>`, where upstream's
  admission pass hands it to `forwardHubRelayRow` (our 4-line hook in `paired-server-ask-admission.ts`).
- Our own card (`src/renderer/src/components/overhedge/hub-relay/`): "<sender> on <A> wants to
  message <chat> on <B> through this computer", Allow once / Always allow <A> → <B> / Deny, pinned
  above the composer of A's asking chat when that chat is open on this computer (mounted beside
  upstream's prompt in `NativeChatStructuredSession.tsx`, +2 lines). RPCs `agent.hubRelayCards`
  and `agent.decideHubRelayCard` (a person only; `hub-relay-card-method.ts`, logic in
  `hub-relay-cards.ts`). Deny sends "Declined on <computer>: a person there did not allow this
  relay" to A's asker. Fixture `OverhedgeHubRelayCard.fixture.tsx`.
- `agent.hubRelayComputers` is registered again (`chat-send-limit-method.ts`), so `orca chat send
  --to …@<B>` on a server can take the hub route. While `HUB_RELAY_HIDDEN` or `HIDDEN_STORE`: as
  build 60 (route refused as on an old build; any relay that arrives is declined, `relay_hidden`).
- Tests: `hub-relay.test.ts` on the real table: the card (ours, not upstream's), Always allow
  (forwards, grants only A -> B, A's agents still have no access), Allow once (no grant), Deny,
  upstream's switch for A admits no relay, the hidden case.

routing.md §2.2 case 4, §2.4, §2.5 and §4 P2: loop and abuse limits on every chat send path the
fork owns, and the desktop as hub for server → server chat mail when the two servers are not
paired with each other.

- **Send limits.** Per (sender, recipient): at most 10 messages per 10 minutes and 60 per hour
  (`src/main/chat-routing/chat-send-limits.ts`). Past a limit nothing is sent and the refusal reads
  "Too many messages to <name>; try again in N min. Nothing was sent." (code `rate_limited`). It
  applies to `agent.sendToChat` (the Send to chat picker shows it as Refused with that reason; the
  picker now also passes `toLabel`, the row's name), `orca chat send` and `orca chat reply` (the CLI
  asks its host through `agent.chatSendLimit` `check`, then `record` after the send went; a reply's
  recipient is the sender of the message it answers), and the hub relay (keyed by the asking server,
  its root chat and sender, to `<target>@<server>`). Upstream orchestration mail (coordinator and
  worker mail, `orca orchestration send`) is never counted.
  - Storage: in memory, per host process; a restart forgets the counts. Chosen on purpose: the
    limits stop ping-pong and floods within minutes, and a restart already breaks any loop, so a
    persisted counter would add a table for no practical gain. The CLI is short-lived, so its counts
    live in the host process it talks to. A host without `agent.chatSendLimit` (older build) limits
    nothing and the CLI sends as before.
  - Hops: a relayed item carries at most sender → hub → target (`CHAT_SEND_MAX_HOPS = 2`); a relay
    address naming another relay is refused with `too_many_hops`. B receives the relayed message as
    plain peer mail, so it can never be relayed on.
  - Not built: routing.md's thread-depth cap (20 messages in a thread without a human turn).
- **Audit.** One line per send in the host's log, on the sender's host and on the hub:
  `[overhedge:chat-send] role=sender|hub path=… host="…" target="…" route=… length=N outcome=…`.
  Never the message body or subject.
- **Hub relay, how to use.** On server A, address a chat on server B by its id:
  `orca chat send --to "orca_session_id:<id>@<B>" --body "…" [--type question] [--via <computer>]
  [--queue] [--dry-run]`. `<B>` is B's name or environment id as the relaying computer knows it; a
  name like `maestro@B` is refused (A has no directory of B's chats: run `orca chat list` on the
  computer to get the id). When A is not paired with B and exactly one paired computer is connected
  to A, that computer relays; `--via` picks one when several are. The receipt is `awaiting-approval`
  (handed to the computer) or, with `--queue` and the computer offline, `queued`.
  - On the computer (the hub): the first relay from A to B shows the same permission card a bot ask
    shows ("<sender> wants to message <chat> on <B> on this computer", Allow once / Always allow
    <A> / Deny) in A's asking chat. "Always allow" is the per-(A → B) grant; "Deny" sends "Declined
    on <computer>" back. No new dialog. With the grant the hub forwards at once with its own `--on
    B` peer mail, under A's message id (idempotent retries), and the sender label "… via
    <computer>".
  - Replies: B's reply comes back on the hub's own pull of B and goes on to A as the reply to A's
    ask (it settles A's question). Refusals (unknown server, same server, limit, hops, expired, B
    unreachable, B's Orca too old) reach A's asker as "Declined on <computer>: <reason>".
  - `--queue`: the address carries a deadline (24 h). The ask waits in A's relay queue until the
    computer pulls; the hub then waits for B while it is unreachable. Past the deadline the hub
    declines it as expired, and A itself takes an unpulled one off its queue and tells the asker
    ("Expired: …", swept on each `agent.chatSendLimit` call and by a one-shot timer at the deadline of each queued send).
    Without `--queue` an offline computer or an unreachable B is refused at once.
  - For always-on server ↔ server mail, pair the servers directly instead (`orca environment add`
    on A with B's pairing code); `orca chat send --to …@B` then uses the existing `--on` route.
- **Design notes.** The relay rides upstream's `--on-client` ask: A sends `orchestration send
  --on-client <computer> --to hub-relay:<B>/<target>[;until=<ms>]`
  (`src/shared/chat-routing/hub-relay-address.ts`), which upstream already queues for the computer
  (its `to` check refuses only `run:`/`dispatch:`/`task:`/`@`), so **server A needs no fork code to
  relay**, only to use `orca chat send`. The grant lives in `overhedge_chat_grants` and a waiting
  relay in `overhedge_hub_relay_cards` (until 1.4.287: upstream's `paired_server_allowances` /
  `paired_server_asks`); an admitted relay waits in `paired_server_asks` under the pseudo agent id
  `hub-relay:<B environment id>`; `pairedServerPullParams` only announces real bots, so the pseudo
  id never reaches a server. The hub's conversation with B has local party `hub-relay:<A's
  conversation id>`, which is how B's replies find A's conversation (no new table).
- **Limits of this version.** A's agent can't answer B's reply through the hub again (a reply to the
  relayed reply is not relayed); start a new `orca chat send`. No "delivered" receipt goes back to A
  (it would wake A's chat for nothing); the hub's audit line has it. The hub must run this fork; an
  upstream desktop declines `hub-relay:` asks as it declines any non-bot ask. Not tested live (no
  real chats were messaged); covered by unit tests with a real orchestration database.
- RPC: `agent.chatSendLimit({ action: 'check'|'record', from?, to?, host?, replyTo?, name?, path?,
  route?, length? })` → `{ ok: true } | { ok: false, code, message, retryInMs? }`;
  `agent.hubRelayComputers({})` → `{ computers: [{ name, onClient }] }` (paired computers that pulled
  within the last minute).
- Files (new): `src/main/chat-routing/{chat-send-limits,hub-relay,hub-relay-shared,hub-relay-forward,hub-relay-queue}.ts`, `src/main/runtime/rpc/methods/agent-conversations/chat-send-limit-method.ts`
  (+ tests for the three chat-routing files), `src/shared/chat-routing/{hub-relay-address,chat-send-limit-contract}.ts`
  (+ address test). Fork files changed: `src/main/chat-routing/send-to-chat-mail.ts` (limits +
  audit deps), `src/main/runtime/rpc/methods/agent-conversations/send-to-chat-method.ts` (passes
  them, `toLabel`), `src/shared/chat-mentions/send-to-chat-contract.ts` (`toLabel`),
  `src/renderer/src/components/overhedge/send-to-chat/send-to-chat-send.ts` (sends `toLabel`),
  `src/cli/chat/{chat-send,chat-commands,chat-specs}.ts` (hub route, `--via`, `--queue`, limits), with new `src/cli/chat/chat-send-core.ts` (types, refusal, receipt, limit calls) and `chat-send-hub.ts` (the hub route).
- Upstream files touched (one-line slots/hooks):
  - `src/main/runtime/orchestration/federation/peer-mail/peer-mail-relay.ts`: +4 -5 since 1.4.291
    (import of `chat-routing/peer-mail-relay-hooks.ts`; `pullOnce` calls its `importPulled` (hub
    relay ask, upstream's `importAsk`, hub relay reply, then upstream's `importItem`) and its
    `pairedServerPullParams` (upstream's plus the chat roster)). Kept in the fork module so the
    file stays within the 300-line cap.
  - `src/main/runtime/orchestration/federation/paired-server-asks/paired-server-ask-admission.ts`:
    +4 (import; `if (isHubRelayRow(row)) return forwardHubRelayRow(...)` first in `admit`).
  - `paired-server-asks-methods.ts` and `NativeChatPairedServerAskStack.tsx`: not touched since
    1.4.291 (our card is separate). `NativeChatStructuredSession.tsx`: +2 (import, our card stack
    beside upstream's). `paired-server-asks-store.ts`: the grant slots (see "Server → Mac chat
    delivery").
  - `src/main/runtime/rpc/methods/agent-conversations/agent-conversation-methods.ts`: +3 -1 (import,
    spread of `CHAT_SEND_LIMIT_METHODS`).
  - `src/shared/rpc-contract/rpc-params-catalog.generated.ts`: +6, from `pnpm
    generate:rpc-params-catalog` (rerun it after a port instead of merging by hand).
  - `overhedge/server-to-mac` (merged here) hooks `client-ask-send.ts` and
    `paired-server-ask-import.ts`; this feature touches neither. Both share `orca chat send`: a send
    goes local, `--on` (paired server), `--on-client` (a desktop that pulls from this host) or through
    the hub, and the limits apply to all four.

## Decision cards and answers panel (branches `overhedge/decisions`, `overhedge/decisions-v2`)

Built 2026-12-01 (variants B + D of the founder's decision-UI mockups); v2 2026-12-03 after the
founder found that a later message's decision 1 overwrote an earlier message's answer 1. v2 was
chosen over making Claude's AskUserQuestion non-blocking (comparison: AskUserQuestion stops Claude
until answered and hides the composer, `claude-structured-inbound-control.ts:30`,
`NativeChatStructuredSession.tsx:154`; Orca already keeps its answers in history as receipts; our
blocks let the agent keep working).

**What it does.** An agent reply stays one message, but the parts that need the person's decision
draw differently in a native (structured) chat:

- **Open decisions, numbered across the chat:** every `[!DECISION]` block in the agent's messages
  since the person's last delivered message, numbered 1, 2, 3... in order; the same number on the
  card and in the panel. A decision quoted by a message of the person's still on its way (queued or
  pending), or whose answers left in a queued card, is no longer open. Upstream's async-question
  rules (reset on a delivered human turn, hide what a queued answer quotes) via its own helpers
  (`isDeliveredNativeChatUserMessage`, `quotedByQueuedAnswer`); the upstream scanner is not touched.
- **Stable ids:** each decision is `<messageId>#<index in its message>`; answers are keyed by it,
  never by the shown number.
- **Cards in the message:** number, the question (its own markdown), the suggested answers as pills,
  and "Other…" ("Answer…" without suggestions). A pill records the answer (the picked one fills with
  a check); "Other…" opens that decision's row in the panel and focuses it. Nothing is sent. A card
  whose decision is no longer open stays, read-only and without a number.
- **Answers panel above the composer** (replaces the v1 bar): the count, "N of M answered" ("N/M"
  under 360px), "Send answers" once something is answered, and one row per open decision: its number
  and question, an arrow button ("Show where this was asked", with tooltip and aria-label), its
  answer in an editable field, and a remove button. The arrow scrolls to a mounted card at once;
  the transcript is virtualized, so for a card in an older message it hands the message to the
  transcript's own jump (upstream's link target, `useBotLinkItemTarget`: pages history in and lands
  the message), waits for the card, scrolls it into view and pulses its border (reworked, see "The
  decisions panel's arrow lands on the first press"). A message the
  transcript can no longer find gets upstream's "Couldn't find that message." toast; any other
  miss gets ours ("Couldn't find where this was asked."). (`decision-show.ts`, branch
  `overhedge/decisions-show-fix`.)
- **Asked again:** when a newer open decision has exactly the same question as an older open one
  (after trimming, collapsing spaces and lowercasing), only the newer one is listed and numbered;
  the older card stays read-only with "Asked again below". Different wording is never merged.
  It sits in the composer's own column (`OverhedgeDecisionAnswersColumn`: the same
  `data-composer-field`, `@container/composer-field`, `native-chat-composer-gutter` and centered
  `--chat-content-max-width` wrappers as NativeChatComposerField), so it lines up with the transcript
  and the composer at every pane width.
- **On send:** the answers go in front of what the person typed, in upstream's async-answer form
  (`> question`, blank line, answer; one per answered decision), through the composer's own send
  (`OverhedgeDecisionComposer` wraps `structuredTransport.send`). They are dropped once the host
  admits the message (sent or queued) and kept when it refuses it. A slash command goes as typed.
  Answers not yet sent live per chat in memory and in localStorage (`overhedge.decisionAnswers.*`).
- **"Send answers" queues like Enter** (branch `overhedge/decisions-send-queue`, 2026-12-07): it
  sends the answers alone with the composer's plain send (`sendDecisionAnswersAlone`: no
  `alternate`), so while the agent works a chat whose follow-ups queue (upstream's default) holds
  them as an ordinary queued card in the queue, delivered when the turn ends. It used to borrow
  upstream's `nativeChatAnswerSendIntent`, which is meant for answers to the agent's own mid-turn
  question and takes the alternate (steer; on Claude, "Interrupt & send"), so it cut into the
  running turn. While the answers wait in that queued card, their cards stay read-only with the
  answer picked and "Answer queued. It goes when the current turn ends." (the answer quoted when it
  is typed); the state goes once the message is delivered. An idle chat sends at once, as before.
  No "send now" action in the panel: Cmd/Ctrl+Enter in the composer still steers.

**Marker grammar** (`src/shared/overhedge-decisions/decision-grammar.ts`):

```
> [!DECISION]
> Drop the old users_old table now, or keep it 30 days?
> - Drop now
> - Keep 30 days
```

- A top-level blockquote whose first line is exactly `[!DECISION]` (any case, nothing else on it).
- Then the question: one or more lines, not empty.
- Then optionally one list (`-`, `*`, `+` or `1.`), last in the block: 0 to 8 suggested answers, one
  line each.
- Anything else (no question, a nested list, text after the list, the marker sharing its line, more
  than 8 options, inside a list or code block) is not a decision and stays the quote it is.
- Never guessed from text: no `?` heuristics. In the CLI, a terminal chat, a mobile client, an
  official or older Orca build, the block reads as an ordinary quote.

**Teaching the agent.** Native Claude chats get a short "Decisions in this Orca chat" section (the
grammar, how answers come back, that suggested answers are written in the user's voice (a picked one
is sent as the user's own message, exactly like a typed one), and: AskUserQuestion only when it truly
cannot continue, `[!DECISION]` for everything else) appended to the instructions Orca already appends to Claude's system prompt
(`claudeBotSessionOptions`: despite its name it runs for every structured Claude session, normal
chats, coordinators and workers alike, because `claudeStructuredLaunchPart` spreads it into the
launch options unconditionally and that is the one launch part of the one structured Claude adapter;
pinned by `src/main/overhedge-decisions/claude-decision-launch.test.ts`). Terminal Claude (including
a worker started as a terminal tab), Codex and other agents are not taught (harmless: they never
write the block; if they do, it still renders).

**How to use.** Nothing to switch on: ask Claude in a native chat for something with open choices;
its decisions show as numbered cards. Click answers or type them in the panel, then send any message
(or "Send answers"); the agent receives each question with its answer, then your text.

**Files.** `src/shared/overhedge-decisions/decision-grammar.ts` (+ test),
`decision-session.ts` (open decisions across messages, ids, the answers block; + test with the
founder's case: A asks 1 and 2, B asks 1, three distinct answers);
`src/main/overhedge-decisions/claude-decision-instructions.ts` (+ test), `claude-decision-launch.test.ts`;
`src/renderer/src/components/overhedge/decisions/`: `remark-overhedge-decisions.ts`,
`decision-markdown-extension.tsx`, `OverhedgeDecisionCard.tsx` (+ render test),
`decision-message-context.ts`, `OverhedgeDecisionScope.tsx`, `decision-session-store.ts` (open
decisions published by the composer, read by the cards), `decision-answers-store.ts`,
`decision-answers-send.ts` (+ test), `decision-pane-dom.ts`, `OverhedgeDecisionAnswers.tsx`
(+ test), `OverhedgeDecisionComposer.tsx`, fixtures `OverhedgeDecisions.fixture.tsx` (across
messages, panel empty / partly / edited / long question / queued answers at 320, 720 and 1240px) and
`OverhedgeDecisionsPane.fixture.tsx` (with the header, 320 to 1240px).

Upstream files touched: `NativeChatMarkdown.tsx` (import + `return withOverhedgeMarkdown({…})`,
3 lines), `NativeChatAssistantMessageRow.tsx` (import swapped, `OverhedgeDecisionPacedMarkdown` in
place of `NativeChatPacedMarkdown`, one `decisions` prop; 3 lines),
`pane/dock/NativeChatStructuredDockFooter.tsx` (one import added, upstream's composer import made
type-only, `OverhedgeDecisionComposer` in place of `NativeChatComposer`; 3 lines),
`claude-bot-session-options.ts` (import + wrap of the instructions read, 4 lines), `en.json`
(`overhedge.decisions` keys). v2 adds no upstream touch.

Limits: mobile shows the quote; a queued card deleted
after sending does not bring its decisions back (and their cards keep "Answer queued") until the
next reload of the chat. No RPC, so
nothing to hide on `method_not_found`. Not verified live in a real chat (fixtures and unit tests).

## Decisions panel folds into a chip (branch `overhedge/decisions-collapse`)

Built 2026-12-21 (the founder's ask: "I want to be able to always hide this window, sometimes it
gets in the way", next to the "1 running ^" worker chip).

**What it does.**

- The answers panel above the composer (inline, one or two decisions) and the "N decisions"
  button bar (three or more) get a leading fold arrow, "Hide decisions" (chevron down, tooltip,
  aria-label). Folded, the panel is a one-line chip, "3 decisions ^" ("1 decision ^"), centered in
  the composer's column and drawn like the worker chip: the same raised surface
  (`WORKER_DOCK_SURFACE_CLASS`), `rounded-xl`, 24px row, a warning dot in place of the worker dot,
  and the chevron. A click unfolds it; focus moves to the control that undoes the fold.
- Remembered per chat (its composer draft scope) in localStorage
  (`overhedge.decisionsCollapsed.<scope>`), so a reload or a restart keeps it folded, until the
  person unfolds it. No decisions, no chip; the fold stays for the next ones. The fold keeps every
  decision id open at that moment (so a reload never shows one as new), and only the 100 most
  recently folded chats are remembered (index `overhedge.decisionsCollapsedChats`, oldest first):
  folding a 101st forgets the oldest fold, which then shows its panel open again.
- A new decision never unfolds it. The fold records the decisions open at that moment; any open
  decision not among them is new: the chip takes the decision cards' warning tone (border and
  background), adds "· 1 new", and pulses once (the cards' ring) when it arrives while the chat is
  on screen. After a reload it stays tinted without the pulse. Unfolding clears it.
- Answers picked on a card or typed in the panel stay while folded (they live in the chat's answers
  store, not in the panel); they still go out with the next message.
- A decision alert's click still lands: the chip carries `data-overhedge-decisions-first`, so the
  click scrolls to and pulses the first open decision's card without unfolding.
- Narrow panes: the chip's "· 1 new" drops out whole before the count is cut; the inline heading
  keeps arrow, count and title together (the title wraps); the button bar's label truncates
  instead of running under its chevron (it used to overflow at 240-320px).

**Files.** `src/renderer/src/components/overhedge/decisions/`: `decision-collapse-store.ts`
(+ test: folded survives a reload, only later decisions are new, nothing new after a reload with
250 open, saved folds capped at 100 chats, damaged values read as open),
`OverhedgeDecisionsChip.tsx`, `OverhedgeDecisionAnswers.tsx` (`DecisionsHideButton`, `onCollapse`),
`OverhedgeDecisionsPopover.tsx` (the dock switches to the chip; focus hand-off),
`OverhedgeDecisionComposer.tsx` (wires the store), `decisions-fixture-parts.test-fixture.tsx`
(the fixture panel wires it too), fixtures `OverhedgeDecisionsCollapse.fixture.tsx` (expanded,
folded, folded with a new decision, its pulse, three-plus; 240 to 1240px, beside the real worker
chip). Screenshots: `decisions/decisions-collapse/screenshots/` in the founder's workspace.

Upstream files touched: `en.json` (`overhedge.decisions` keys `chipCount_one/_other`, `chipLabel`,
`chipNew_one/_other`, `hide`; 6 lines). The chip imports upstream's `WORKER_DOCK_SURFACE_CLASS`
read-only. No RPC, so nothing to hide on `method_not_found`; it works the same against a remote
host and in the web client (localStorage is per window/browser, so the fold is per device).

Limits: the fold is per device (localStorage), not synced across the Mac and the phone. Mobile
shows the decisions as quotes, so it has no panel to fold. Not verified live in a real chat
(fixtures and the store test).

## Decision cards in messages fold to one line (branch `overhedge/fold-cards`)

Built 2026-12-23 (the founder's screenshot: a card in a message and the decisions panel together
filled half the screen; both should be small).

**What it does.**

- A `[!DECISION]` card in a message folds to one 24px line drawn like the panel's chip
  (`WORKER_DOCK_SURFACE_CLASS`, `rounded-xl`): number badge, the question cut with an ellipsis, a
  chevron. A click anywhere on the line opens it; the chevron in the open card's header folds it. One
  button in both states (`aria-expanded`, `aria-controls`), so focus stays on it.
- Defaults: a card waiting for an answer is open. A card with an answer (picked, typed or queued) and
  one that is no longer open (the person replied since, or it was asked again below) is folded. The
  line shows a chosen answer after a check mark and a queued one after a clock; in a narrow line only
  the mark stays. Once delivered, the answer is no longer known to the card, so the line has none.
- Picking an answer folds the card at once, with keyboard focus moved to the line. "Other..." folds
  only after the field is left (Enter, Escape, or a press elsewhere, which lands first).
- A fold or unfold by hand wins over the default and is remembered per decision in localStorage
  (`overhedge.decisionCardFold.<chat>/<decision>`), the newest 300 (index
  `overhedge.decisionCardFolds`, oldest forgotten). Only a choice that differs from the default is
  kept. Until the composer has published the chat's open decisions, cards stay open.
- Answers, sending, numbering and the panel's and chip's counts do not read the fold. "Show where
  this was asked" scrolls to and pulses a folded card without opening it.

**Files.** `src/renderer/src/components/overhedge/decisions/`: `OverhedgeDecisionCardFold.tsx` (line
and toggle), `use-decision-typing.ts`, `OverhedgeDecisionCard.tsx`, `decision-collapse-store.ts` (one
bounded remembered store, now shared by the panel's fold and the cards'; + test),
`decision-session-store.ts` (`useOpenDecisionsKnown`), fixture `OverhedgeDecisionCardFold.fixture.tsx`
(240 to 1240px).

Upstream files touched: `en.json` (`overhedge.decisions` keys `foldCard`, `foldCardTooltip`,
`unfoldCard`, `unfoldCardAnswered`; 4 lines). No RPC. Limits: the fold is per device; the phone app
shows decisions as quotes, so it has no card to fold.

## The decisions panel's arrow lands on the first press (branch `overhedge/fold-cards`)

Built 2026-12-23 (the founder: "Show where this was asked" needed 5 to 10 clicks in a long chat).

**Why it missed.** The arrow scrolled with the browser's smooth `scrollIntoView`, and any scroll the
transcript writes meanwhile (rows arriving or measuring above the view, a jump still settling)
cancels it partway, so each press moved a little or not at all. Two more cases: the wait gave up 4 s
after the press while older history was still loading and each new press started the jump over; and a
question inside a finished turn's "Worked for..." fold has no row, so the jump never found it.

**What it does now.**

- A card in a transcript is scrolled by upstream's `scrollMessageToTop` with an inset that centers it:
  the jump ends follow-the-end and holds its row while others measure and arrive. It is instant, not
  animated. A card outside a transcript (fixtures) keeps the browser scroll.
- The wait lasts until the transcript reports its own jump landed (60 s at most), then 4 s for the card
  to draw. Pressing the same arrow again joins the jump under way.
- A jump that was replaced or given up is ended in the transcript too, so it never lands later: another
  arrow (also one to a card already drawn), the 60 s limit, the reader scrolling, or any other jump
  (rail, Find, a link). A card shown after a wait takes the focus only if it is still where the press
  left it, never from a text field.
- A jump to a loaded message hidden by its finished turn opens that turn (upstream's `unfold`, set for
  every linked item in `use-native-chat-bot-link-jump.ts`), and it stays open. This also covers bot
  links and decision alerts.

**Files.** `decisions/`: `decision-show.ts`, `decision-pane-dom.ts`, `OverhedgeDecisionCard.tsx`,
`use-announced-navigation.ts`, tests, and `OverhedgeDecisionsJump.fixture.tsx`: the real transcript with
240 rows; each fixture presses the arrow once and fails unless the card is in view and stays there.

Upstream files touched: `native-chat-transcript-scroll-context.ts` (optional `scrollMessageToTop` and
`beginNavigation`), `NativeChatMessageList.tsx` (the scroll
context is built after the navigation), `bot-link-item-target.ts` and
`use-native-chat-bot-link-jump.ts` (optional `started` and `settled` on a target), and
`use-native-chat-transcript-navigation.ts` (`beginNavigation` announces itself on the scroller). No
RPC.

These fixtures take about 8 s each per theme, which took the gate's single request for all shots past
Node `fetch`'s 300 s wait for headers ("fetch failed"). Upstream file touched for it:
`config/scripts/component-fixtures/fixture-server-client.mjs` calls the server with `node:http`.

## Decision alerts: notify and highlight chats that wait for a decision (branch `overhedge/decision-alerts`)

Built 2026-12-07 (the founder's ask: a notification only when a chat sends a decision, its own
sound, and chats with open decisions standing out in the sidebar; design and choices A-E in
`decisions/decision-alerts/` in the founder's workspace).

**What it does.**

- **Open decisions for every chat, not only the open one.** A chat's own host (this computer or a
  paired server) answers `agentSession.overhedgeOpenDecisions {sessionId}` from its journal with
  the same rules as the answers panel (`openSessionDecisions` over the whole chat, words as the row
  draws them): `{ sessionId, open: [{ id, messageId, question }] }`, questions cut to 300 chars. The
  host caches the answer per chat by journal cursor and pending sends, so a chat that has not moved
  is not read again.
- **Kept current in the window** (`OverhedgeDecisionAlertsBridge`, mounted beside upstream's
  attention bridge): every chat the sidebar lists, the same list upstream's status and attention
  bridges follow: each chat tab in every workspace (this Mac and paired servers, focused or not)
  plus a bot's thread and run sessions that have no tab yet. Per chat, one read when it appears, then a read after every turn its host
  finishes (upstream's turn-completion feed) and whenever its status or newest prompt changes
  (upstream's status feed: the person answered, from any window or the phone). Reads of one chat
  never overlap. An open chat's composer publishes its own live count, which wins while it is
  mounted (an answer leaving clears the badge at once).
- **Notification, once per new decision.** A read that finds decisions it has not seen announces
  them in one notification: "<project / workspace> - Claude needs input", body "Decision: <first new
  question> (+N more)". The first read of a chat in a window only records what is open (no burst
  after a start or reload); announced ids are kept in localStorage
  (`overhedge.decisionAlerts.seen.v1`, newest 300 chats x 64 ids), so a reload or restart never
  repeats one. It goes through upstream's delivery: macOS permission, per-server and per-workspace
  mutes, hidden-workspace mute and "Suppress while focused" (founder's B: no banner and no sound
  when that chat is on screen in a focused window). Its attention key starts with
  `overhedge-decision:`. Clicking it opens the chat (upstream's click routing) and then presses the
  first open decision's "Show where this was asked" arrow, which scrolls to and pulses its card.
- **Settings -> Notifications**, under "Agent needs input": **Decisions** (on by default; a decision
  follows this switch, not "Agent needs input"), **Only decisions from chats** (founder's C: a chat
  finishing a turn stays quiet; decisions, permission requests and questions still notify; terminals
  untouched), **Decision sound** (founder's A: Same as notifications, Off, the nine built-in sounds,
  or an own file) with **Test**. A decision with its own sound (or Off) gets a silent banner and the
  window plays the sound itself, read from this computer's Orca (`overhedge.decisionSound`, the file
  named in this computer's settings, never one the caller names; quiet under macOS Focus except for
  Test). Volume is upstream's notification volume. Stored in `settings.notifications`
  (`overhedgeDecisionAlerts`, `overhedgeOnlyDecisions`, `overhedgeDecisionSoundId`,
  `overhedgeDecisionSoundPath`), normalized field by field.
- **Sidebar** (founder's D): a chat row with open decisions shows a count badge in the decision
  cards' warning colour and a subtle tint (an inset wash and a 2px left stripe in
  `--status-warning-background` / `--status-warning`, drawn as box-shadows so the row's own hover
  and selected backgrounds stay underneath). Compact rows (default) and full rows. It clears when
  every decision is answered or asked again, and stays hidden for a server whose Orca predates the
  read (`method_not_found`, remembered per host). A collapsed workspace card's agent pill shows a
  warning dot while any chat under it (workers included) waits for a decision
  (`OverhedgeDecisionPillDot.tsx`). No Dock bounce or count (founder's E).

**Files.** `src/shared/rpc-contract/overhedge-open-decisions-params.ts`,
`src/shared/overhedge-decisions/decision-words.ts`, `decision-notification-settings.ts` (+ test:
defaults, normalizing, the Decisions / Only-decisions gate, the silent banner);
`src/main/chat-routing/open-decisions-rpc.ts` (+ test: ids, clear on answer, cache, long questions,
unknown chat), `decision-sound-rpc.ts` (+ test);
`src/renderer/src/components/overhedge/decision-alerts/`: `decision-alerts-tracker.ts` (+ test:
seed, dedupe, restart, clear on answer, remote target, old server, no overlap, closed tab),
`decision-alerts-seen.ts`, `decision-alerts-read.ts` (+ test: remote target, method_not_found),
`decision-alerts-client.ts`, `decision-alerts-store.ts`, `decision-alerts-notify.ts`,
`decision-alerts-click.ts` (+ test), `decision-sound.ts`, `use-local-decision-count.ts`,
`OverhedgeDecisionAlertsBridge.tsx`, `OverhedgeDecisionRowBadge.tsx`, `OverhedgeDecisionPillDot.tsx`,
`OverhedgeDecisionSettings.tsx`, `OverhedgeDecisionAlerts.test.tsx` (settings toggles, the badge, the
pill dot), fixtures `OverhedgeDecisionPill.fixture.tsx` (collapsed pill with and without the dot),
`OverhedgeDecisionAlertsSidebar.fixture.tsx` (compact and full rows: plain, selected, hovered, with
and without decisions, 240 and 420px) and `OverhedgeDecisionSettings.fixture.tsx` (defaults, own
file + Only decisions, alerts off, the sound menu). `OverhedgeDecisionComposer.tsx` (fork file)
publishes the open chat's count.

Upstream files touched:

- `src/shared/notifications/notification-settings-types.ts`: import + `NotificationSettings` is
  `OverhedgeDecisionNotificationSettings & {...}` (2 lines).
- `src/shared/notifications/notification-settings-defaults.ts`: import + spread of the defaults (3).
- `src/main/persistence/applying-settings/onboarding-normalization.ts`: import + spread of the
  normalized fields (3).
- `src/main/notifications/notification-delivery-service.ts`: import + `desktopAllowed` wrapped in
  `overhedgeNotificationAllowed` (4).
- `src/main/ipc/notifications/native-notification-delivery.ts`: import + `||
  overhedgeDecisionBannerSilent(args, settings)` in the silent check (5).
- `src/renderer/src/app-shell/AppBackgroundServices.tsx`: import + `<OverhedgeDecisionAlertsBridge />` (2).
- `src/renderer/src/components/settings/notifications/NotificationsPane.tsx`: import + the section (5).
- `src/renderer/src/components/sidebar/workspace-card/activity/worktree-card-compact-agent-row.tsx`:
  import (4) + the badge in `rowBadges` + the tint class (6 in all).
- `src/renderer/src/components/sidebar/workspace-card/activity/worktree-card-compact-agents.tsx`:
  an `overhedgeDecisionDot` prop on the pill, rendered while collapsed (3).
- `src/renderer/src/components/sidebar/workspace-card/activity/worktree-card-agent-keyed-summary.tsx`:
  import + the dot passed to the pill (2).
- `src/renderer/src/components/dashboard/DashboardAgentRow.tsx`: import (4) + the badge in both
  title layouts + the tint class (7 in all).
- `src/main/runtime/rpc/callers/teammate-method-classes.json` (the two methods classified),
  `src/main/runtime/rpc/layout-write-reply-contract.test.ts` (1), `en.json`
  (`overhedge.decisionAlerts` keys). `agentSession.overhedgeOpenDecisions` rides on the fork's
  `CLAUDE_CHAT_STATUS_METHODS` list (the `agentSession.` lazy group).
- `lazy-overhedge-rpc-method-groups.ts` (fork file, spread into `lazy-rpc-method-groups.ts`): an
  exact-name group for `overhedge.decisionSound`; the sound picker and Focus check are provided from
  main's IPC setup (`register-core-handlers.ts`, 2 lines; `overhedge-decision-sound-provider.ts`), and `rpc-method-registry.ts`: import + spread (2). It cannot ride
  on the `agentSession.` group: the lazy loader routes by name, and teammates may not be refused an
  `agentSession.` method.

**Limits.** Not verified on a real Mac: the banner, its click, the macOS permission and the sound
(fixtures, unit tests and the server build only). Phones are not sent decision alerts (the desktop
sends them with `mobileDeliveredByHost`; a server's own phone pushes are unchanged). A decision
that arrives while the window is closed is counted on the sidebar after the start but not
announced.

## Stats & Usage: period, all computers, accounts (branch `overhedge/stats-usage`)

Built 2026-12-02 (research and decision: `decisions/stats-usage/research.md`, Option B).

**What it does.** Settings → Stats & usage → Overview now says what its numbers cover and lets you
change it:

- **Period & coverage bar**: Today / 7d / 30d / 90d / All / Custom (From and To with the upstream
  month calendar), "Orca workspaces only" or "All folders", and, with paired servers, the host
  shown or **All my computers**. One caption under it states all three, e.g. "Last 30 days (Nov 3,
  2026 – Dec 2, 2026) · Orca workspaces only · orca-ide".
- **Cards**: Total tokens (with sessions), Est. cost labelled "API list-price equivalent, not your
  subscription bill", Active days "x of N", and "Read from cache" (cache reads ÷ all input, one
  decimal rounded down, so it never reads 100% unless it is).
- **Notes**: unpriced models by name with their tokens ("No price, not in the cost:
  codex-auto-review (51M)"), Muse has no prices; "Updated …" and "data from <earliest day>".
- **Tokens per day** for the period (per week past 92 days).
- **Providers** with "Top model" and "Top project" spelled out (the old "claude-opus-5-5 ·
  maestro" read like an account).
- **Computers** (All my computers): every paired host asked in parallel (background calls, 20 s
  timeout, idle hosts are not woken), one row each, and "Not counted: …" naming hosts that are
  offline, run an older Orca, failed, or are the **same computer** reached twice (deduplicated by
  the runtime id the host answers with, so SSH + paired serve count once).
- **Claude accounts**: per managed account (email), System default, another Claude folder, and
  **Unattributed**. Transcripts carry no account and account homes link `projects/` to the default
  home, so the account comes from a new ledger: every Claude hook's `transcript_path` names the
  config folder Claude runs under (`$CLAUDE_CONFIG_DIR/projects/…`); the hook server records
  `(session id, file id, folder, first/last seen)` in `<userData>/overhedge-claude-account-ledger.json`
  (debounced, 20 000 sessions max). A session counts whole under the folder it was last seen in by
  its last turn; everything not seen (before recording began, outside Orca) is the Unattributed rest
  of the period's total. Rows show "recorded since <date>" and the footnote that whole sessions
  that ended in the period count, so a long session may include earlier usage.
- **Top cards**: "Lifetime on <host>" with "Since <date> · not affected by the period below";
  "Agents spawned" is now **Agent turns** (it counts every start of work), "Agent working time
  (summed)".

**How it works.** New RPC `overhedge.usage.range` (`workspace` permission, read-only, params
`{from, to, scope, refresh?}`, days are the answering host's local days). Its handler forwards to
the host's usage service operation `overhedge:range` (desktop backend process or orcad), which for
each provider cuts a copy of the store's persisted state to the days (daily rows by day, sessions
by their last turn's local day, as upstream's presets do) and calls the store's own `getSnapshot`
with range `all` while that copy is in place (synchronous swap, restored in `finally`), so totals,
scope, prices and the unpriced flag are upstream's. **Upstream `getSnapshot` is unchanged.** A
cache schema this build does not know answers `unsupported-schema` ("Not readable" badge); known
versions are in `KNOWN_USAGE_SCHEMA_VERSIONS`, and `usage-range-query.test.ts` reads the stores'
current versions so a re-port that bumps one fails until it is checked. `refresh: true` starts a
background scan when stale; the overview re-reads every 8 s while any host scans. Labels for
account folders are added in the main process from the account router. The renderer sums hosts
with upstream's `buildUsageOverview` per host. **Hides on `method_not_found`**: when the shown host
lacks the RPC, upstream's overview renders instead; in All my computers such a host is listed as
"runs an older Orca".

**Not exact by design.** Est. cost is list price, never a bill. Account rows: whole sessions;
sessions Orca never saw are Unattributed; a `/login` inside a running Claude is not seen. Hosts
bucket days in their own time zone.

Files: `src/shared/overhedge-usage/usage-range-contract.ts`,
`src/shared/rpc-contract/overhedge-usage-range-params.ts` (namespace zod import, mobile-safe),
`src/main/overhedge-usage/` (`claude-account-ledger.ts`, `claude-account-ledger-recorder.ts`,
`claude-account-labels.ts`, `usage-range-query.ts`, `usage-range-service.ts` + tests),
`src/main/runtime/rpc/methods/host-management/overhedge-usage-range.ts`,
`src/renderer/src/components/overhedge/stats/` (`OverhedgeUsageOverview.tsx` container,
`OverhedgeUsageOverviewView.tsx`, `UsagePeriodBar.tsx`, `usage-range-sections.tsx`,
`usage-range-breakdowns.tsx`, `OverhedgeLifetimeCards.tsx`, `usage-period.ts`,
`usage-range-model.ts`, `usage-range-client.ts`, `usage-view-store.ts`,
`usage-range-sample.test-fixture.ts` (synthetic data), tests, `OverhedgeUsageOverview.fixture.tsx`).

Upstream files touched (all one-line slots):
`src/main/backend/usage-service.ts` (import + `registerOverhedgeUsageRange`, 2 lines),
`src/main/agent-hooks/server/server-ingest-normalization.ts` (import + record call, 2 lines),
`src/main/agent-hooks/server/server-ingest-structured.ts` (import + record call, 2 lines),
`src/main/runtime/rpc/methods/lazy-rpc-method-groups.ts` (import + spread of the fork's
`lazy-overhedge-rpc-method-groups.ts`, which holds the `overhedge.usage.` group, 2 lines),
`src/main/runtime/rpc/methods/rpc-method-registry.ts` (import + spread, 2 lines),
`src/renderer/src/components/stats/StatsPane.tsx` (2 imports; the cards line becomes
`summary && OVERHEDGE_LIFETIME_CARDS ? <OverhedgeLifetimeCards/> : summary ? (` keeping upstream's
block; `<UsageOverviewPane />` wrapped as our overview's `fallback`; 6 lines),
`src/shared/rpc-contract/rpc-params-catalog.generated.ts` (regenerate, 2 lines),
`src/renderer/src/i18n/locales/en.json` (our `overhedge.stats` block, +99 lines).
Watch upstream PR #29680 (overview range selector): if it lands, keep our caption, custom dates,
all computers and accounts, and drop our presets in favour of its state.

## Open-chat mention chips (branch `overhedge/mention-chip`)

Built 2026-12-03.

**What it does.** When a person @mentions an open chat in a native chat, the message still ends
with the routing note the agent needs (`[Orca chat "video" (Claude chat in workspace "FUTURE" on this
machine): orca_session_id:... — message it with orca chat send --to ...]`), unchanged. Their own bubble
no longer shows that note: each `@video` in it draws as a compact chip (chat icon and the name the
user gave the chat; a terminal icon for an agent terminal). Hover or keyboard focus shows a tooltip
with the name, `kind · workspace · host` ("Claude chat · FUTURE · this Mac") and either "Click to
open this chat" or why it can't open: "Not open on <host> now", "<host> isn't paired with this
computer", or "Open agent terminals from the sidebar". Clicking a chip whose chat has an open tab on
this computer or on a paired server this window knows opens that workspace and focuses the tab;
any other chip is not a link. A long name truncates (16rem).

- **History.** Nothing new is sent: messages sent before this change are read by the same shape
  (the trailing block of note lines after one empty line). A note line that does not parse, a
  note-like line in the middle of a message, or a note whose `--to` names another chat stays text.
  Upstream's crew notes (`[Orca agent ...]`) stay text. A mention the body no longer spells still
  shows, as a chip after the text.
- **Hosts.** "this machine" in a note is the host of the chat it was sent in (the bubble's
  `runtimeContext.target`); a paired server is matched by its saved name, then by the `--on` selector.
- **Composer.** Unchanged: the draft already shows upstream's agent pill for an open chat.
- **CLI, mobile, older builds.** Untouched; they keep the plain text. Copy keeps the full text.

**Files** (fork-owned, `src/renderer/src/components/native-chat/open-chat-mentions/`):
`open-chat-mention-text.ts` (parse the notes, build the chip marks: private-use marks around base64
JSON of the mention and sending host), `open-chat-mention-target.ts` (host and open-tab lookup),
`open-chat-mention-markdown.tsx` (remark plugin + span renderer, wraps the previous span renderer),
`OpenChatMentionChip.tsx` (chip, tooltip, click), tests `open-chat-mention-text.test.ts` and
`OpenChatMentionChip.test.tsx`, fixture `OpenChatMentionChips.fixture.tsx` (five messages: one
mention, two, next to a file mention, unreachable server, long name; 320/720/1240 px; tooltips
open) — `pnpm fixtures:shot '*OpenChatMentionChips*' --theme both`.
`src/renderer/src/components/overhedge/markdown/overhedge-markdown-extension.ts` composes our
markdown additions (decisions, then mention chips). en.json: four `overhedge.chatMentions.chip*` keys.

**Upstream files touched:**

- `native-chat/messages/rows/NativeChatUserMessageBody.tsx`: +1 import line, 1 line changed
  (`content={openChatMentionMarkdown(drawnMarkdown ?? markdown, runtimeContext?.target)}`).
- `native-chat/markdown/NativeChatMarkdown.tsx`: 1 line changed (the decisions import now imports
  `withOverhedgeMarkdown` through `native-chat-bold-paragraph.ts`, for the line limit).

## Claude Code commands in the chat (branch `overhedge/slash-a`)

Design: `decisions/slash-commands/research.md` (Option A). A Claude chat's `/` menu already comes
from the session's own catalog (upstream). This adds what the CLI's terminal-only commands need:

- Terminal-only built-ins (`/permissions`, `/hooks`, `/memory`, `/status`, `/help`, `/export`,
  `/theme`, ...: 61 commands and 6 aliases; probed on Claude Code 2.1.333, which answers them in an SDK
  session with "isn't available in this environment") never reach Claude. The server writes an
  Orca row saying where the same thing lives in Orca (or "open a terminal and run claude there")
  and "Nothing was sent to Claude", and accepts the send. Table:
  `src/shared/chat-routing/claude-chat-commands.ts`. Drift guard: a name the session's own catalog
  reports (live, else at rest) is passed through, so a command a newer Claude Code runs headless,
  or a user's custom command of that name, works as before; an unknown catalog leaves the table
  in charge.
- The `/` menu lists the useful ones (15: help, status, permissions, hooks, memory, export, rewind,
  tasks, add-dir, branch, diff, copy, plugin, skills, login) as "Not in chat: <where>", and leaves
  out `__remote-workflow`, `workflow-launch-exec` and `heapdump`. Done in the catalog the server
  serves (`withClaudeChatCommandRows`), so desktop and phone, old and new, show the same.
- Settings guard: `/config key=value` and `/autocompact <value>` save to the account's global
  `settings.json` (every chat and terminal on that account, not just this chat). The first send
  gets a warning row and nothing is sent; the same command sent again within 2 minutes (a new
  send, not a client retry) goes to Claude. Chosen over refusing outright (users can still do it
  on purpose, from the phone too) and over a new confirm control (needs client changes, and old
  clients would lose the command). The bare forms only print and pass.
- `/rename <name>` renames the Orca chat (`setUserConversationName`); bare `/rename` has Orca name
  it from the conversation (`regenerateConversationName`). `/fast [on|off]` sets the chat's
  `fastMode` option through `host.setOption` (bare toggles). Both answer with a row.
- Composer (shared, so desktop and newly built phones): `/clear <name>` runs `/clear` (the name only
  labels the CLI's picker; Orca keeps the earlier conversation in the chat's history); `/effort
  status` goes to Claude, which prints the effort it runs at (it used to try to set effort to
  "status").
- Desktop only: `/branch` forks like `/fork` (`/branch <name>` says the fork takes no name);
  `/rewind`, `/checkpoint`, `/undo` press "Rewind to here" on the latest message that offers it
  (its own confirmation follows; a disabled one shows its reason). Where that cannot run, the send
  reaches the server, which answers with the pointer row (that is also what the phone gets).
- Old servers: no rows and no interception, exactly as before; no new RPC, so nothing to hide on
  `method_not_found`.
- Fork files: `src/shared/chat-routing/claude-chat-commands.ts`,
  `src/main/chat-routing/claude-chat-command-{guard,host,send,rows}.ts`,
  `src/renderer/src/components/overhedge/slash-commands/use-overhedge-claude-chat-aliases.ts`,
  `OverhedgeSlashCommands.fixture.tsx` (menu and rows, narrow and wide); the ledger in
  `structured-agent-session-orca-notice.ts` gained `peek` (a retried warning send replays its
  answer instead of counting as the confirmation). Tests: `claude-chat-commands.test.ts`,
  `claude-chat-composer-dispatch.test.ts`, `claude-chat-command-guard.test.ts`,
  `claude-chat-command-rows.test.ts`.
- Upstream files touched: `structured-agent-session-composer.ts` (import + hook, 8 lines),
  `NativeChatRewindAction.tsx` (`data-overhedge-rewind` attribute, 1 line), `en.json` (two keys in
  our `overhedge` block); already-fork lines extended: `structured-agent-session-send-compatibility.ts`
  (import + one more intercept, 2 lines), `structured-agent-session-command-reads.ts` (import +
  rows, 4 lines), `use-native-chat-composer-command-picker.ts` (import + aliases, 12 lines).

## Claude Code panels (Option B)

Orca's own panels for Claude Code's terminal-only commands (design:
`decisions/slash-commands/research.md`, Option B), one branch each. They build on "Claude Code
commands in the chat" (Option A): a command with a panel keeps its table entry, gets
`panel: <menu description>` instead of "Not in chat", and the desktop composer opens the panel.
Where no panel can open (the phone, an older desktop, or a host without the panel's RPC), the
command is sent and the chat's host answers it as text. All panels open in one dialog host,
`OverhedgeClaudePanelsHost` (mounted once in `App.tsx`), through `openOverhedgeClaudePanel`.

### /status (branch `overhedge/slash-b-status`)

- What Claude Code's `/status` shows, read-only: Claude Code version, model (the running one;
  the chosen one, effort and Fast mode from Orca), permission mode, account (email, plan,
  organization, provider as Claude signed in; the Orca-managed account below), folder and extra
  folders, output style, Claude's session id, the Orca chat id, the config folder, and MCP
  servers with their state as Claude reported them at start ("Manage MCP servers" opens Orca's
  MCP panel, which is live). A chat at rest shows what Orca chose for it and says Claude starts
  with the next message.
- `agentSession.claudeStatus` (new RPC, `workspace` permission, read-only) answers on the chat's
  own host (this computer or a paired server). It reads the live Claude process's `initialize`
  reply and first `system/init` frame, kept in `src/main/claude/chat-status/` (published next to
  Remote Control's observer, dropped when the process exits), and the chat's record.
- Desktop: `/status` opens the panel. A host that answers `method_not_found` is remembered, and
  `/status` is sent there instead. Phone and older desktops: the server answers `/status` with one
  status line in the transcript; it leaves out the account email and the Orca account (rows stay
  in the transcript and may be mirrored). The `/` menu row reads "Show this chat's Claude version,
  model, account, folder and MCP servers".
- Fork files: `src/shared/rpc-contract/overhedge-claude-status-params.ts`,
  `src/main/claude/chat-status/claude-chat-status-sessions.ts`,
  `src/main/chat-routing/claude-chat-status{,-rpc}.ts`,
  `src/renderer/src/components/overhedge/claude-panels/` (open store, opener, client, view, host,
  fixture); the Option A files gained the `panel` field, the panel alias and `panelText`. Tests:
  `claude-chat-status.test.ts`, `claude-panels.test.ts`, new cases in
  `claude-chat-commands.test.ts`, `claude-chat-command-guard.test.ts`,
  `claude-chat-command-rows.test.ts`.
- Upstream files touched: `App.tsx` (import + host, 2 lines), `structured-agent-session.ts`
  (import + methods, 2 lines), `claude-structured-start-ending.ts` (import + observer, 2 lines),
  `rpc-params-catalog.generated.ts` (regenerate with `pnpm generate:rpc-params-catalog`),
  `en.json` (keys in our `overhedge` block); already-fork lines extended:
  `use-native-chat-composer-command-picker.ts` (import + `openPanel`, 2 lines).

### /help (branch `overhedge/slash-b-help`, stacked on `overhedge/slash-b-status`)

- Every command the chat can run, grouped: run by Orca (`/model`, `/effort`, `/fast`, `/plan`,
  `/clear`, `/compact`, `/mcp`, `/status`, `/help`, `/resume`, `/fork`, `/branch`, `/rewind`,
  `/btw`, `/usage`, `/rename`, `/rc`, `/orca-account`, `/orca-migrate`), Claude Code's own
  commands this chat runs, the user's and plugins' commands, skills, and Claude Code's
  terminal-only commands with where each lives in Orca. A filter on name and description; picking
  a runnable command puts `/<name> ` in the chat's composer. A name the session reports itself
  stays the session's (drift guard). Grouping: `src/shared/chat-routing/claude-chat-help.ts`.
- No host call: the panel reads the `/` catalog the composer already has, so it opens on any
  host. Where no panel opens (phone, older desktop) the server answers `/help` with one line naming
  the commands by group (lists capped at 40 names, skills counted). The `/` menu row reads "Show
  every command this chat can run".
- Files: `claude-chat-help.ts` (+ test), `OverhedgeClaudeHelpView.tsx`,
  `OverhedgeClaudeHelp.fixture.tsx`; the panels host, opener and open store learned `help`; the
  guard's host answers `panelText('help')`. No new upstream file touched (the `/status` slots
  carry it).

### /memory (branch `overhedge/slash-b-memory`, stacked on `overhedge/slash-b-help`)

- Read-only, like Claude Code's `/memory` list: the CLAUDE.md files Claude reads for the chat, in
  its reading order (managed, the account's own in its config folder, every CLAUDE.md in the
  folders above the chat's folder, the project's CLAUDE.md and .claude/CLAUDE.md, CLAUDE.local.md),
  each with scope, size, last change and a collapsible preview of its first 4 KB, then Claude's auto
  memory notes (MEMORY.md first, up to 50, the folder as the running Claude reports it in
  `system/init` `memory_paths.auto`). Files that would go in the project but don't exist yet are
  listed as "Not created yet"; managed, folder-above and .claude/CLAUDE.md only when present.
- "Open in editor" opens the file in Orca's editor on the chat's host, through the chat file-link
  opener (`openDetectedFilePath`, explicit editor destination); a file that can't open says so in a
  toast. Nothing is written by Orca: editing happens in the editor, by the user.
- `agentSession.claudeMemory` (new RPC, `workspace` permission, read-only: stat and the first 4 KB)
  answers on the chat's host; registered with `agentSession.claudeStatus` (no new upstream slot).
  Hosts answering `method_not_found` are remembered per method (`claude-panel-read.ts`, now also
  behind `/status`). Phone and older desktops get a line listing the files in use.
- Drift guard for all panels: a session's own command named like a panel (a user's /memory, or a
  newer Claude Code running it) runs as itself on desktop, and `/help` lists it as the session's.
- Files: `claude-chat-memory{,-rpc}.ts` (+ test), `overhedge-claude-memory-params.ts`,
  `OverhedgeClaudeMemoryView.tsx`, `claude-memory-open.ts`, `claude-panel-read.ts`,
  `OverhedgeClaudeMemory.fixture.tsx`; `rpc-params-catalog.generated.ts` regenerated.

### /hooks (branch `overhedge/slash-b-hooks`, stacked on `overhedge/slash-b-memory`)

- Read-only, like Claude Code's `/hooks` list: every hook Claude runs for the chat, grouped by
  event, with matcher ("every match" when none), type, timeout, what it runs, and where it is set;
  then the files hooks come from (managed `managed-settings.json`, the account's `settings.json`,
  the project's `.claude/settings.json` and `.claude/settings.local.json`, and each loaded plugin's
  `hooks/hooks.json` from `system/init` `plugins`), each with its count and "Open in editor". A
  file that sets `disableAllHooks` is called out; a file that isn't valid JSON shows the parse error.
- Orca never writes a settings file here, and never `~/.claude/settings.json`: editing is the
  user's, in Orca's editor.
- `agentSession.claudeHooks` (new RPC, read-only) answers on the chat's host; phone and older
  desktops get a line with the hooks by event and the files they come from.
- Files: `claude-chat-hooks{,-rpc}.ts` (+ test), `overhedge-claude-hooks-params.ts`,
  `OverhedgeClaudeHooksView.tsx`, `OverhedgeClaudeHooks.fixture.tsx`; the panels host gained
  `usePanelRead` (shared by `/memory` and `/hooks`); `rpc-params-catalog.generated.ts` regenerated.

### /add-dir (branch `overhedge/slash-b-add-dir`, stacked on `overhedge/slash-b-hooks`)

- The folders Claude may read and edit in the chat besides its own: the ones added for this chat
  (with Remove), the ones Orca sets at launch (attachments, visuals; listed, not removable), and a
  field to add a folder by its full path on the chat's computer (`/add-dir <path>` fills it). Phone
  and older desktops: `/add-dir <path>` adds the folder on the server and answers with what
  happened; bare `/add-dir` lists them.
- How: Orca hands the chat's list to its running Claude with `apply_flag_settings`
  `{ permissions: { additionalDirectories: [...] } }`. Probed on Claude Code 2.1.333: it takes
  effect at once (the next `system/init` reports it), deep-merges with the launch `--settings`
  (other flag settings stay; a later fast-mode change keeps the folders), a new list replaces the
  old one (so Remove works), and no settings file is written (`~/.claude/settings.json` was
  checked unchanged). The list is kept in Orca's own `<userData>/overhedge-chat-folders.json`,
  keyed by the chat's /clear root like the account pins, and handed to every new Claude process
  of the chat when Orca publishes it (`claude-chat-status-sessions.ts`). Paths must be absolute and
  existing folders on the chat's host; the chat's own folder and repeats are refused.
- `agentSession.claudeFolders` (new RPC: `list`, `add`, `remove`) answers on the chat's host.
- Files: `claude-chat-folders{,-rpc}.ts` (+ test), `claude-chat-folder-store.ts`,
  `overhedge-claude-folders-params.ts`, `OverhedgeClaudeFoldersView.tsx`,
  `OverhedgeClaudeFolders.fixture.tsx`; the panel alias carries the typed argument; the guard's
  `panelText` gets the argument; `rpc-params-catalog.generated.ts` regenerated.

### /export (branch `overhedge/slash-b-export`, stacked on `overhedge/slash-b-add-dir`)

- Upstream checked first: no chat `/export` there (only the hand-off context export, #44203).
- The conversation as plain text: a header (date, folder, what was shortened), then each message
  as `[user] ...`, `[assistant] ...`, tool calls as `[tool Name] {...}`, the same per-message
  format a hand-off to another agent uses (`formatWorkerTranscriptMessage`). Orca reads the chat's
  journal (`continuationContext()`, the hand-off read), so it works whether or not Claude runs;
  tool outputs over 32 KiB come as their start and end, and the panel says how many.
- The panel shows the message count and size, Copy (exports up to 2 MiB) and Save under a file
  name in the chat's folder (suggested as `<date>-<first message>.txt`, like Claude Code's;
  `/export <name>` fills it). Save writes a new file only (`wx`): an existing file is never
  replaced, and names with folders or a leading dot are refused. After a save, Open shows the
  file in Orca's editor. Phone and older desktops: `/export <name>` saves on the chat's host and
  answers with the path; bare `/export` says how.
- `agentSession.claudeExport` (new RPC: `preview`, `save`) answers on the chat's host.
- Files: `claude-chat-export{,-rpc}.ts` (+ test), `overhedge-claude-export-params.ts`,
  `OverhedgeClaudeExportView.tsx`, `OverhedgeClaudeExport.fixture.tsx`; `rpc-params-catalog.generated.ts`
  regenerated.

### Plugin link handlers (branch `overhedge/link-handlers`)

`contributes.linkHandlers` (names from upstream issue stablyai/orca#58539): a trusted-worker plugin
opens the links it declares. Author contract: "Links the plugin opens" in
`docs/reference/plugin-authoring.md`. Desktop window only; the phone and web clients are unchanged.

- Plain click opens the menu with a row per matching plugin. Cmd/Ctrl+click opens the plugin when it
  is the only match and its `defaultSetting` boolean is on, else the browser as before.
  Shift+Cmd/Ctrl+click still opens Orca Browser.
- Main resolves the setting into the plugin list entry (`opensByDefault`) and sends `plugins:changed`
  when it changes, so the menu builds without asking main.
- The patterns are in the approval fingerprint.
- After the worker accepts, the clicked window hands the link to its own panel as `link.opened`
  (`plugin-panel-link-delivery.ts` waits for the frame, the frame shell waits for the listener).
- `PLUGIN_LINK_HANDLERS_SINCE` is `1.4.322`, one past the newest stock Orca without it when this was
  written. Fork builds before this one and stock up to 1.4.321 say "requires Orca >=1.4.322"; this
  build meets it through `pluginHostVersion`. That also makes a build on an older base accept
  plugins that ask for stock 1.4.320-1.4.322 fields; it then names the `contributes` key it lacks.
  Stock 1.4.322 and later without the point fall back to `contributes: unknown key "linkHandlers"`.
- Files: `plugin-link-handler-{match,contribution}.ts`, `plugin-link-handler-invocation.ts`,
  `plugin-link-handler-listing.ts` (main), `plugin-link-handlers.ts` (renderer),
  `LinkActionPopover.fixture.tsx`.

### Chat file names in a folder the message names (branch `overhedge/chat-folder-links`)

A relative path the chat's folder does not have is tried in the absolute folders the same settled
message names, extending upstream's `<folder name>/<file>` fallback (stablyai/orca#69481). Written to
be offered upstream; drop it on the port that brings the same behaviour.

- Order: the path as written, the root-name reading, then the nearest folder named before the file,
  then later ones; at most four folders per file. The link carries the absolute path the host confirmed.
- A folder is an absolute path with a trailing separator, or one with two or more segments that does
  not look like a file. Not `~/`, fenced code or authored links. A run of prose that names several
  folders gives none to its own paths.
- The phone can only check its own workspace, so a named folder outside it adds no links there.
- `runtimePathsExist` now splits a batch by the folder it addresses. Before, one chat-scratch path
  in front made a paired host look up every workspace name in the scratch folder, so missing names
  were underlined and opened nothing.
- New files: `native-chat-named-folders.ts` (shared), `comment-markdown-named-folders.ts` (renderer),
  `runtime-path-existence-batch.test.ts`.
- Upstream files touched: `native-chat-file-link-{tree,existence}.ts`, `native-chat-root-name.ts`,
  `runtime-path-existence-batch.ts`, `CommentMarkdown.tsx`, `comment-markdown-block-pipeline.tsx`,
  `use-mobile-markdown-tree.ts`, `use-mobile-native-chat-markdown-links.ts`, two tests.

## External inbox

Branch `overhedge/external-inbox`. Durable external messages (Slack mentions that the kit helper
received) are queued into one owner-approved native chat on this host. API and CLI:
`decisions/external-inbox/api.md`; guarantees and limits: `decisions/external-inbox/report.md`.

How it works:

- `orca chat enqueue-external` (RPC `externalInbox.enqueue`) checks a version-1 request whole.
  - It commits records, dedup keys, sequence and receipt in one SQLite transaction (`overhedge-external-inbox.sqlite` in userData, WAL, `synchronous=FULL`, 0600), then answers.
  - Duplicates and aliases are detected per principal, source and route; conflicts refuse the whole request.
  - Backpressure is retryable.
- A delivery loop per host process waits out each route's fixed 2 s window (never extended).
  - It seals the pending records into one batch: one prompt of whole records, within 200 KiB.
  - It sends the batch with upstream's `sendAgentTurn` (queue delivery, `admissionOnly`, expected fence and epoch).
  - The operation id is saved before the call. An unknown outcome is reconciled with the chat's operation ledger and resent only under the same id.
  - A busy chat is waited on; holds (question, permission, Stop, failure pause) are read, never cleared.
- `orca chat external-status` reports each record from the chat's own evidence (ledger and `orca agent wait`'s verdict).
- The message is attributed to `External inbox (<route>)`, never the person. Orca's lines are kept apart from one escaped JSON line per record, between nonce markers.
- Routes bind a chat by its Orca session and running session (a rename keeps it).
  - `/clear`, replacement, deletion or another host fences the route.
  - A rebind starts a new generation; older input stays fenced unless `--carry`.
- Callers: only the host owner, outside agent sessions. Paired devices, phones and teammates are refused, and every `externalInbox.*` method is in the teammate refused class.
  - The principal key (hash stored) scopes and attributes the helper. It is not a sandbox against same-user processes.
  - On an older host the CLI answers `incompatible_runtime` and nothing is accepted.

Fork-owned files:

- `src/shared/chat-routing/external-inbox-{contract,key,render}.ts`
- `src/shared/rpc-contract/external-inbox-params.ts`
- `src/main/chat-routing/external-inbox/*`
- `src/main/runtime/rpc/methods/agent-conversations/external-inbox-methods.ts`
- `src/cli/chat/external-inbox-{commands,specs}.ts`

Tests:

- `external-inbox-render.test.ts`
- `external-inbox-{intake,delivery,recovery,host}.test.ts` (host: real native chat host, Codex and Claude)
- `external-inbox-methods.test.ts`

Fork files extended: `src/cli/chat/chat-specs.ts` (4 lines) and `src/cli/chat/chat-commands.ts`
(2 lines), which import and spread the inbox specs and handlers.

Upstream files touched:

- `src/main/runtime/construction/deferred-external-conversations.ts`: import plus one call that installs the inbox, 3 lines (since 1.4.316; `orca-runtime-agent-transitions.ts` is at its line cap).
- `src/main/runtime/rpc/methods/agent-conversations/agent-conversation-methods.ts`: import plus spread, 2 lines.
- `src/main/runtime/rpc/callers/teammate-method-classes.json`: nine `externalInbox.*` names in `refused`, 9 lines.
- `src/shared/rpc-contract/rpc-params-catalog.generated.ts`: regenerated, 20 lines.
- `src/shared/cli/cli-argument-boundary.ts`: `carry` in `CLI_BOOLEAN_FLAGS`, so `--carry` is a switch, 2 lines.
- `config/main-blocking-helper-baseline.txt`: 9 rows, 1 line each, every one with an `# overhedge fork:` note.
- `config/main-sync-fs-baseline.txt`: 2 rows, 1 line each, every one with an `# overhedge fork:` note.
- `config/main-blocking-sqlite-baseline.txt`: 1 row with an `# overhedge fork:` note (since 1.4.323, when `pnpm lint` began to run every ratchet).

The inbox uses synchronous SQLite on the main process, as upstream's orchestration DB does: short transactions per enqueue or delivery step, on its own small file. The baseline rows make that visible to the ratchets; they need reviewer sign-off.

## Team orchestrators

Branch `overhedge/team-orchestrators-311`, on the 1.4.311 base (spec and founder's decisions:
`decisions/team-orchestrators/spec.md` in the founder's workspace). Team members see the project
orchestrators on the shared team server from their own Orca and message them, so people can cover
for each other. Nobody can stop, restart, re-account or take over another person's orchestrator;
maestro is excluded.

How it works:

- **Team access, not a pairing.** The host user gives each person an external inbox principal
  `team-<person>` of the new source `team` (`orca chat team-access add`), whose key goes into a team
  access file (owner-only JSON: server name, person, the server's WebSocket endpoint and E2EE public
  key, the key). The host keeps only the key hash. Routes from every person to every project
  orchestrator are ordinary inbox routes (`orca chat external-route add`); a team principal's route to
  `maestro` is refused at add and rebind (`team_maestro_excluded`), and ignored by every team read and
  send even if one existed.
- **A limited kind of connection.** The teammate's Orca connects to the server's existing encrypted
  WebSocket with the team key as its token (direct connections only, not Relay). When the key is no
  paired device's token, the E2EE token auth asks `resolveTeamAccessDevice`, which signs it in as
  `overhedge-team:team-<person>` with an `overhedgeTeam` grant and nothing else. Every request of that
  socket goes to `answerTeamAccessRequest` (`src/main/chat-routing/team-orchestrators/
  team-access-dispatch.ts`) and never to the RPC dispatcher: three methods (`overhedgeTeam.status`,
  `.thread`, `.send`), each limited to that person's own routes; anything else is `forbidden`. The
  key is checked again on every message, so a rotated key closes the socket at once.
- **Status record** (`overhedgeTeam.status`), per routed orchestrator: chat name, project and owner
  (set by the host user: `orca chat team-orchestrator set --chat X --owner P [--project Q]`), state,
  last activity, whether a turn is running, the current work line, open `[!DECISION]` questions
  (question text only, as the decision alerts read them) and what it published in `[!SCHEDULED]`
  blocks. Current work comes from Orca's orchestration status when the chat coordinates an open run
  (`<objective> (N/M tasks done, K running)`), else from its last summary line (the last plain line of
  its last agent message). No new field was added: both already exist. Every line passes
  `teamSafeLine` (one line, control and bidi characters removed, emails, tokens and long secrets
  masked). Nothing else of the chat is sent: no transcript, tool output, files, keys or account.
- **Messages** (`overhedgeTeam.send`) go through the external inbox (its key check, dedup by the
  sender's client message id, 2 s window, queue delivery behind a running turn). The batch reads
  `[Orca: team message - from: <person> via team access - ...]`, then the standing rule
  (`src/shared/overhedge-team/team-standing-rule.ts`: teammates are not the owner; answer them; act on
  anything that changes code, servers, money or releases only with the owner's approval, unless the
  owner said otherwise; how to publish `[!SCHEDULED]`), then one escaped JSON line per message. At most
  12 messages a minute per person, 8,000 characters each.
- **Replies** (`overhedgeTeam.thread`): the person's own messages on that route with their state
  (waiting, delivered, answered, not delivered) and, for an answered one, the last agent message of
  the turn its batch started (read from the chat's journal by that batch's operation id).
- **Owner notification** (founder's decision 2): the status record lists, only to an orchestrator's
  owner, teammates' messages to it from the last 7 days. The owner's Orca reads its team servers every
  minute while running and announces each new one once ("<person> via team access: ...") through
  upstream's notification delivery; announced ids are kept in localStorage, and the first read ever
  only records what is there.
- **Team panel** (Cmd+J "Team orchestrators..."): add a team access file (paste), pick a server, one
  row per orchestrator (project, chat and owner, the work line, last activity, open decisions),
  quiet rows (no activity for 24 h, unknown, or unavailable) dimmed and sorted last; opening a row
  shows the status card and the thread with replies (they scroll), and a message box that stays in
  view below them. It refreshes every 30 s while open. This computer keeps the entries in `overhedge-team-servers.json` (userData, 0600); the key
  never reaches the window. `overhedge.team.*` (this computer's own Orca only) keeps the entries and
  relays the three calls over a `RemoteRuntimeRequestConnection`.

Setup on the team server (host user, plain shell, never in a chat):
`docs/overhedge/team-orchestrators/team-setup.sh --config <file> [--apply]` (dry run by default).
The config names the server, its endpoint, an output folder, the people and the chats with
owner/project; it creates the access files, owners and routes (person x chat), skips `maestro`, never
overwrites, and writes `team-orchestrator-rule.md` for each orchestrator's own instructions.

Fork-owned files:

- `src/shared/overhedge-team/team-{contract,chat-facts,standing-rule}.ts`,
  `src/shared/rpc-contract/overhedge-team-params.ts`
- `src/main/chat-routing/team-orchestrators/*` (auth, dispatch, status, messages, host port, owner
  methods, team chats store; tests `team-access.test.ts`, `team-status.test.ts`)
- `src/main/overhedge-team/team-{servers-store,client-methods}.ts`
- `src/cli/chat/team-access-{specs,commands}.ts`
- `src/renderer/src/components/overhedge/team/*` (panel, view, model, client, open store, Cmd+J
  entry, owner alerts; `OverhedgeTeamPanel.test.tsx`, fixtures `OverhedgeTeamPanel.fixture.tsx`:
  rows, thread, dimmed row, refused send, empty, unreachable, add form, at 420 and 1000 px)
- `docs/overhedge/team-orchestrators/team-setup.sh`

Fork files extended: the external inbox (`team` source; the batch renders a team header and lines;
`team_chats` table; `externalInbox.teamChatSet|teamChatRemove|teamHostKey`; the maestro refusal in
route add/rebind; the CLI specs and handlers spread the team ones), `overhedge-quick-actions.ts`.

Upstream files touched:

- `src/main/runtime/rpc/server/mobile-e2ee-authenticated-device.ts`: import + `overhedgeTeam?` (3).
- `src/main/runtime/rpc/mobile/mobile-device-auth-resolvers.ts`: import + the team key fallback (4).
- `src/main/runtime/rpc/mobile/mobile-socket-device-key.ts`: import + the per-message recheck (4).
- `src/main/runtime/rpc/server/runtime-rpc-lifecycle.ts`: extends the fork's
  `OverhedgeTeamWebSocketDispatch` (`team-websocket-dispatch.ts`, which sends a team socket's requests
  to the team handler and every other socket to upstream's dispatch) instead of
  `RuntimeRpcWebSocketDispatch` (import + 1), and a team socket is no desktop client (2).
- `src/main/runtime/rpc/methods/rpc-method-registry.ts` (2), `lazy-overhedge-rpc-method-groups.ts`
  (fork file, the `overhedge.team.` group),
  `teammate-method-classes.json` (nine names refused), `rpc-params-catalog.generated.ts`
  (regenerated), `App.tsx` (2), `AppBackgroundServices.tsx` (2), `en.json` (`overhedge.team` keys).

Limits: direct connections only (a teammate must reach the server's WebSocket, e.g. over Tailscale);
no Relay. One reply per batch: messages from several people in one 2 s window share one turn and
see the same reply. The owner notification needs the owner's Orca running with a team access of its
own. Not yet verified on a live server (unit tests and fixtures only); no keys or routes were created
anywhere.

## Fork self-update (branch `overhedge/fork-self-update`)

Upstream's updater stays off for fork builds (`releaseUpdatesAllowed()` is untouched and still
false; no `latest*.yml` is published). This is the fork's own check, for any fork user.

**What it does.**

- Each host asks the public GitHub releases API of `ferbiy/orca-overhedge` (no token; another fork
  sets `ORCA_OVERHEDGE_RELEASES_REPO=owner/name`) at most every 4 hours, and only when someone reads
  its status (the window reads it at start and every 30 min), so an idle server makes no calls.
  After a failed check it retries after 30 min.
- Newer means: the newest non-draft, non-prerelease tag `v<ver>-overhedge.<n>` has a higher `<n>`
  than the running build. The running build's release is found by its commit (`.g<sha10>` in the
  app version and in the asset names), because the mac zip once carried its own workflow's
  counter (builds 25 = release 53); without a match its own `+overhedge.<n>` counts.
- The notice (bottom-right card, main window only): "Overhedge build N is available", the release
  notes (the body up to `## Install`, its links as plain text), Release page, Later (hides it until a newer build) and
  **Update and restart**. Nothing installs without that click (or auto-install, below).
- Before the restart, if agents are working (upstream's `hasWorkingUpdateAgents`, the rows its
  team-restart hold uses) the card asks "N agents are still working. Restart now anyway?" with
  upstream's own update reassurance line ("Your terminal sessions and most chats won't be
  interrupted during the update"). The quit runs as an update quit
  (`setStartupUpdateInstallInProgress`), so terminals stay with their host and chats resume.
- Settings -> General -> Updates: "Check for Overhedge updates" (on), "Install Overhedge updates
  on quit" (off; on = download in the background and install at the next quit, no relaunch), and
  "Check now" with the current build. Stored per host in `<userData>/overhedge-self-update.json`.
  Auto-install writes its helper as soon as the build is staged, so Electron's `will-quit` (which
  does not wait for promises) only has to start it, synchronously. On the button, the helper is
  started before `app.quit()`.
- Settings -> Servers -> a paired server's details: that server's own status ("This server runs
  Overhedge build N" / "build N is available ... install the new build there and restart it").
  Read only: `overhedge.selfUpdate.install` answers `not-installable` on any host without the
  desktop installer (orca serve, orcad), so a client can never update a server. Server restarts
  stay manual (announce them to workflow, maestro and kit first).

**Install, macOS** (ad-hoc signed, so no Squirrel): fetch `SHA256SUMS` from the release (release.sh
already uploads it as `<sha256>  <name>`; no release.sh change), stream the `-mac-arm64.zip` to
`<folder of Orca.app>/.orca-overhedge-update/<tag>/` (same disk as the app, checked, so every move
is a rename and a failed swap can never leave half a bundle) hashing as it goes (size and sum must match, or the
file is deleted), unpack with `ditto -x -k`, check the bundle, delete the zip. Then a helper script
(`fork-update-swap-script.ts`, started detached with `/bin/bash`) waits for Orca's pid (15 min,
else changes nothing), copies `~/Library/Application Support/orca` to
`~/orca/backups/orca-data-<date>` (skipped with a log line when free disk < data + 2 GB). The copy
lists files, folders and links (sockets and pipes of the terminal host are left out on purpose),
pipes them through `tar`, and counts as done only when both tars exit 0 (GNU tar's "file changed
while reading" is tolerated and logged), the copied entry count matches the list and the rename to
the final name succeeds; only then are the older `orca-data-*` deleted (other folders in
`~/orca/backups` are left alone). A failed copy is removed, the older backups stay, and the update
stops with the old build relaunched, deletes the old `Orca-previous.app` (kept if a process still runs
from it, e.g. an old terminal host; the current build then goes to `Orca-previous-<date>.app`),
moves `Orca.app` -> `Orca-previous.app`, the new app in (if that fails, whatever reached the app
path is removed before the old app is moved back), clears
quarantine, removes the download and runs `open Orca.app`. Log:
`~/Library/Logs/Orca/overhedge-self-update.log` (both the app's and the helper's lines). Refused with
a reason: Intel Macs (no build), a translocated app (run from the zip), a non-writable
`/Applications`.

**Install, Linux AppImage:** the same, with the AppImage downloaded next to itself
(`.orca-overhedge-update/`), the old file kept as `<name>-previous.AppImage`, data from
`~/.config/orca`. A `.deb` desktop app and every server (deb, serve) only show the notice.

Not verified: a real install on a Mac or AppImage (never run here); the swap helper was tested
only against a temp folder (`fork-update-swap-script.test.ts`). Mobile shows nothing (no method on
the phone's allowlist). With `ORCA_DESKTOP_CORE_OWNER=backend` (upstream's internal switch, off by
default) the runtime has no installer and shows the notice only.

Server version: on a server deb `orca serve` runs orcad, whose own version (`0.1.0+<hash>`) and the
CLI's `out/package.json` (the upstream base only) name no fork build, so the server never saw an
update (live check of build 89: `forkBuild: false`). `orca serve` now hands orcad the root
`package.json` version (in app.asar beside `appRoot`) in `ORCA_OVERHEDGE_APP_VERSION`
(`overhedge-serve-app-version.ts`); the host service uses it only when its own version is not a
fork version. An orcad the desktop starts over SSH (not through `orca serve`) still reports none.

Files (new): `src/shared/overhedge-self-update/` (`fork-release-selection.ts`,
`self-update-contract.ts`, test), `src/shared/rpc-contract/overhedge-self-update-params.ts`,
`src/main/overhedge-self-update/` (`fork-release-feed.ts`, `fork-update-download.ts`,
`fork-update-stage.ts`, `fork-update-swap-script.ts`, `self-update-prefs.ts`,
`self-update-installer-slot.ts`, `self-update-service.ts`, `self-update-host-service.ts`,
`self-update-rpc.ts`,
`electron-self-update-installer.ts`, tests), `src/renderer/src/components/overhedge/self-update/`
(card, host, settings, server notice, client, hook, copy, `OverhedgeSelfUpdateCard.fixture.tsx`).

Upstream files touched (one-line slots):

- `src/main/ipc/register-core-handlers/register-core-handlers.ts`: import + `provideOverhedgeSelfUpdateInstaller(runtime)` (2).
- `src/main/runtime/rpc/methods/rpc-method-registry.ts`: import + spread (2).
- `src/main/runtime/rpc/callers/teammate-method-classes.json`: the three methods refused for teammates (3).
- `src/renderer/src/app-shell/root-surfaces/AppNotificationCards.tsx`: import + the card host (2).
- `src/renderer/src/app-shell/root-surfaces/AppNotificationCards.test.tsx`: pre-imports `UpdateCard` like `AgentCliUpdateCard`, so its cold load stays outside the 1s `findByRole` wait when the gate runs it beside other files (1).
- `src/renderer/src/components/settings/updates/GeneralUpdateSettingsSection.tsx`: import + rows (2).
- `src/renderer/src/components/settings/runtime-environments/server-rows/runtime-server-row.tsx`: import + server notice (2).
- `src/shared/rpc-contract/rpc-params-catalog.generated.ts` (regenerated).
- `src/renderer/src/i18n/locales/en.json` (`overhedge.selfUpdate` keys).
- Fork file `lazy-overhedge-rpc-method-groups.ts`: the `overhedge.selfUpdate.` group.
- `src/cli/runtime/serve/startup/serve-orcad-launch.ts`: import + `...overhedgeServeAppVersionEnv(options.appRoot)` in both orcad base envs (3); fork file `overhedge-serve-app-version.ts`.

## Message bookmarks (branch `overhedge/bookmarks`)

Bookmark any delivered message in a native chat, name it if you like, and get back to it from a list
in that chat or from one list of every chat.

- **In a chat:** the bookmark button in a message's action row, or "Bookmark message" in its
  right-click menu. The button bookmarks at once and then offers a name; without one the lists show
  the message's first line. A bookmarked message keeps a small filled mark (and its name) where its
  action row appears. The bookmark button at the top of the message rail, under the chat header's
  icons, opens this chat's list.
- **Everywhere:** Cmd+J, "Message bookmarks...", or "All bookmarks" under a chat's list: a sheet of
  this computer's and every paired server's bookmarks, grouped by chat, with search. A browser
  client has no computer of its own, so there it lists the servers only.
- **Phone page:** Bookmark / Remove bookmark in a message's long-press sheet. No list there yet: the
  phone has no jump to a message to open one with.
- **Storage:** the host that keeps the chat, `<userData>/message-bookmarks.json`
  (`src/main/message-bookmarks/`), at most 2,000. Clients read it over `messageBookmarks.*` (owner
  only) and hear changes on `messageBookmarks.subscribe`. An unreadable file is set aside as
  `.corrupt-<ms>`, and so is a copy of one with unreadable entries before they are dropped; a file
  from a newer version is never written over, and the list says so.
- **Gone targets:** a list checks its messages when it opens. One whose chat was deleted or whose
  message was rewound shows "No longer available" and can only be removed.
- **Not covered:** subagent transcripts, bot group rooms and terminal-backed chats.

For an upstream PR everything lifts out as is except three fork lines: the group in
`lazy-overhedge-rpc-method-groups.ts`, the entry in `cmd-j/overhedge-quick-actions.ts` and the
fixture's use of `overhedge/fixture-support`. It follows stablyai/orca#78585 in keying by
`sessionId` + message id and in placing the button after Reply; that PR keeps its pins in
localStorage, so its Home list could read this store instead.

## Chats stop at your message (branch `overhedge/build-next4`)

By default a chat no longer scrolls along with every reply. After you send, it follows the reply only
until your message reaches the top, then stands still, so coming back later you read on from there.

- **Setting:** Settings > Chat & voice > "Follow new messages" (`nativeChatFollowNewMessages`,
  absent = off). On brings back upstream's scrolling.
- **How:** `components/overhedge/chat-scroll/`. `ChatReadingHold` answers `follow`, `stop` or `align`
  each time a followed transcript grows; `useChatFollowGrowth` replaces upstream's pin to the end in
  `use-native-chat-transcript-scroll.ts`, and `useReadingTranscriptScroll` finds the last message of
  the reader's own. The arrow still goes to the end.
- **Coming back to a chat:** it stands where it was left, at the end too; what arrived meanwhile waits
  below. Orca remembers that place until it restarts. A chat opened for the first time since then opens
  at the last message of the reader's own.
- **Upstream fix it needs:** `use-native-chat-kept-row-sizes.ts` (`dropRowSizesOutOfView`). Coming back
  drops the remembered row heights; upstream then shrank each mounted row from its estimate and moved
  the scroll with it, though nothing on screen had moved. A chat left near its end came back a screen
  higher (872 px in our trial), other places only flickered. Worth sending upstream.
- **Glow:** `ChatScrollGlow` shows with the arrow, while there is more below. It lies behind the
  whole chat, from a little above the message box to the pane's end, so the chat's strips clear the
  way they do over a theme image (`--chat-pane: transparent`) and only the root paints the canvas.
  Transform-only animation, paused when hidden, still when the system asks for less motion.
- **Not covered:** bot group rooms still follow, and the phone page has its own scrolling.
- **Try:** `ChatScrollGlow` fixtures; `chat-reading-hold-follow.test.tsx` runs the whole sequence.

## Update notices from other tools (branch `overhedge/update-notices`)

A tool on an Orca host writes `<userData>/update-notices/<id>.json`; Orca shows its version, its
update and its own update command. Author contract: `docs/reference/update-notices.md`. The fork
knows no such tool by name: examples, tests and fixtures use a made-up "Acme Tools".

- **Host** (`src/main/update-notices/`): `UpdateNoticeFiles` reads and checks the files (regular, own,
  not writable by group or others, no links), `UpdateNoticeRuns` keeps one run per tool in
  `<userData>/update-notice-runs/`, `UpdateNoticeService` watches the folder while someone listens.
  RPC `updateNotices.list|subscribe|unsubscribe|start|choose|dismissRun`.
- **A run** is a script in a background terminal of the floating workspace. The script writes its pid
  and the exit code to files, so the result survives an Orca server restart. Before the exit code it
  copies the tool's progress file, so the steps left for a person survive with no window open. An exit
  code is final; without one the run only looks failed and is worked out again at every read. On Linux
  a pid is matched by boot id and start ticks, not by the clock.
- **Windows** runs only an absolute `.exe` whose arguments PowerShell passes on unchanged
  (`updateCommandProblem`); the card explains a refusal. Not tried on a real Windows host.
- **Who**: `start` and `dismissRun` take only `isConsentDesktop` callers (a person's window here, or a
  paired desktop window). The CLI, plugins, phones, browsers and teammates are refused, and
  `start` refuses when the version or command differs from what the person saw. An agent on the host
  has the same OS user, so it can still run the tool's command itself.
- **Window** (`components/overhedge/update-notices/`): `UpdateNoticeCard` is the one card, for this
  build's own update and for tools; `OverhedgeUpdateBadge` is in the status bar. Only the main window
  opens cards by itself, and only it has the self-update card. Update sends the version and command
  the card has shown, and is off for two seconds after they change (`useSeenUpdate`). Dismissals are in localStorage per host, tool and `available`. A host is
  asked only while it is connected. Not on the phone or the web client.
- `use-self-update-status.ts` is now one shared reader per host, so the badge, card and settings agree.
- CLI: `orca update-notices path` (`src/cli/update-notices/`).

Upstream files touched (lines):

- `src/main/ipc/runtime-client/desktop-renderer-runtime-capabilities.ts`: this computer's window calls
  `start` and `dismissRun` as the owner (3).
- `src/main/runtime/rpc/callers/teammate-method-classes.json`: the five methods refused (6).
- `src/main/runtime/rpc/methods/rpc-method-registry.ts`: import + spread (2).
- `src/renderer/src/app-shell/root-surfaces/AppNotificationCards.tsx`: the self-update host became `OverhedgeUpdateCards` (2).
- `src/renderer/src/components/dashboard/terminal-preview/AgentTerminalPreview.tsx`: `autoFocus` prop, default as before (8).
- `src/renderer/src/components/status-bar/StatusBarSurface.tsx`: import, the badge, and the bar as a named container (3).
- `src/renderer/src/i18n/locales/en.json`: `overhedge.updateNotices` keys (46); `en-runtime-required.json` regenerated.
- `src/renderer/src/web/runtime/client/web-runtime-subscription-contract.ts`: the stream (1).
- `src/shared/remote-runtime/relay/client/relay-stream-unsubscribe.ts`: the stream and its unsubscribe (5).
- `src/shared/rpc-contract/rpc-params-catalog.generated.ts`: regenerated (12).

## A closed page cannot end the app

An uncaught "Object has been destroyed" in the main process (a late event reaching a page or window
that is already gone) is recorded as `main_destroyed_object_access` and the app keeps running. Any
other uncaught error still quits, as upstream does. Upstream file touched:
`startup/process-failure/main-process-error-guards.ts`. The case seen on 2026-12-25 (the debugger
`detach` listener in `guest-cdp-input-scale.ts`) is fixed by upstream's own #76855.

## Build a commit

Workflow: `.github/workflows/overhedge-server-deb.yml` (Actions tab: "Overhedge server deb").

```bash
# Any commit of the fork (full SHA); the workflow file itself is taken from --ref.
gh workflow run overhedge-server-deb.yml -R ferbiy/orca-overhedge --ref overhedge/ci \
  -f ref=$(git rev-parse origin/overhedge/main)
gh run list -R ferbiy/orca-overhedge --workflow overhedge-server-deb.yml -L 1
gh run watch <run-id> -R ferbiy/orca-overhedge --exit-status
```

- Refs that do not contain the workflow (e.g. `archive/overhedge/remote-control`) build fine
  through `-f ref=...` while dispatching from `overhedge/ci`.
- It runs upstream's `qualified-orcad-template.yml` (the same server-template qualification
  release-cut uses, on GitHub-hosted runners), then builds and packages the deb only. That reusable
  workflow, `node-server-tests.yml` and `.github/actions` are taken from `overhedge/ci`, which is
  synced to v1.4.330; keep them in step with the base when it moves again.
- No secrets are needed. The build is unsigned and has telemetry compiled to null.
- Package version: `<package.json version>+overhedge.<run number>.g<sha10>`, e.g.
  `1.4.324+overhedge.21.g0123456789`. dpkg sorts it above `1.4.324`. The app's own version checks
  ignore the `+...` part (`src/shared/app-lifecycle/identity/app-version.ts`), so the app still
  counts as 1.4.324 (also for the chat store's old-journal retirement, which waits for a later
  version than the one that copied the profile).
- Use a full 40-character SHA for `-f ref=<sha>`: actions/checkout cannot fetch a short one.
- Pushing an edit of the workflow file to an `overhedge/**` branch starts a run that skips every
  job. It exists only so GitHub lists the workflow for dispatch; the workflows that count are the
  ones on `overhedge/ci`.

## macOS app

Workflow: `.github/workflows/overhedge-mac-app.yml` on `overhedge/ci` ("Overhedge mac app").

```bash
gh workflow run overhedge-mac-app.yml -R ferbiy/orca-overhedge --ref overhedge/ci \
  -f ref=<full sha of overhedge/main> -f arch=arm64
```

- Upstream builds the mac app in `release-mac-build.yml` (dispatched by `release-cut.yml`) with a
  Developer ID certificate (`MAC_CERTS`), notarization (`APPLE_ID`, app password, team
  6CX3WHS9HZ) and `ORCA_MAC_RELEASE=1` (hardened runtime, `sign-mac-app.mjs`). We have none of
  those secrets. The fork workflow runs the same build steps without `ORCA_MAC_RELEASE` and packages
  a zip with `electron-builder --mac zip --arm64 -c.mac.identity=-`, i.e. an **ad-hoc** signature
  (an unsigned arm64 app would be killed at launch). Not notarized, no hardened runtime.
- Same `appId` (`com.stablyai.orca`) and product name, so it uses the same data
  (`~/Library/Application Support/orca`, `~/.orca`) as the official app.
- Updates: upstream's updater (electron-updater, feed
  `https://github.com/stablyai/orca/releases/latest/download`, `latest-mac.yml`, Squirrel.Mac)
  starts only in a packaged app; the overhedge guard turns it off for this build (above). The
  workflow refuses a ref without the guard and checks that `app.asar`'s package.json carries the
  stamped `+overhedge` version the guard keys on.
- Keychain: Electron safeStorage keeps its key in the login keychain item "Orca Safe Storage",
  whose access list trusts the official app's designated requirement (Apple anchor + team
  6CX3WHS9HZ + `com.stablyai.orca`). An ad-hoc app does not match it, so macOS asks once for the
  login password; **Always Allow** keeps everything readable. Deny leaves Orca-encrypted secrets
  (saved API keys, connector tokens) unreadable for that run; nothing is re-encrypted. An ad-hoc
  signature changes with every build, so each new build asks again. Claude Code's own credentials
  are written and read by the `claude` CLI through `/usr/bin/security`, so they are unaffected.
  Privacy grants (Files and Folders, Accessibility, Screen Recording for computer use) are tied to
  the signature too and may need granting again. A stable self-signed certificate (one-time
  "Always Allow", then quiet across builds) would avoid the repeat prompts; not set up.
- Install (manual): quit Orca; keep the official app as `Orca-official-<version>.app`; unzip the
  artifact; `xattr -dr com.apple.quarantine Orca.app`; move it to `/Applications`. Rollback:
  quit, reinstall the official app from https://github.com/stablyai/orca/releases (or orca.dev).
  Step by step: [docs/overhedge/install/macos.md](docs/overhedge/install/macos.md).

## Linux desktop app

Same package as the server: the `orca-ide_<ver>+overhedge.<n>.g<sha>_amd64.deb` from "Overhedge
server deb" is the full Electron desktop app (upstream ships one deb for desktop and headless use).
The same workflow also packages `Orca-<ver>_overhedge.<n>.g<sha10>-linux-x86_64.AppImage` as a
separate artifact (`linux-appimage-Orca-<ver>_overhedge.<n>.g<sha10>-linux-x86_64`) for non-Debian
distros (built as upstream's `orca-linux.AppImage`, then copied to the versioned name); that step is
`continue-on-error`, so it never blocks the server deb.

- Upstream releases Linux as AppImage + deb + rpm for x64 and arm64 (`release-cut.yml`,
  `--linux AppImage deb rpm`). We build x64 deb + AppImage only.
- The deb installs `/opt/Orca`, `/usr/share/applications/orca-ide.desktop` (`StartupWMClass=orca`),
  hicolor icons and `/usr/bin/orca-ide`; `after-install.sh` sets `chrome-sandbox` to 4755, so the
  Chromium sandbox works on Ubuntu 24.04's AppArmor userns restriction. Its `depends` include
  libsecret-1-0 plus the headless helpers (xvfb, xdotool, xclip, python3-gi), harmless on a desktop.
  Package name `orca-ide`, the same as the official deb: installing ours over it (or the reverse
  with `--allow-downgrades`) is a normal dpkg upgrade; dpkg sorts `<base>+overhedge.N` above `<base>`.
- Updates: upstream checks `https://github.com/stablyai/orca/releases/latest/download`
  (`latest-linux.yml`). On an AppImage it downloads and installs on quit automatically
  (electron-updater AppImageUpdater, when automatic updates are on); on a deb it offers the update,
  downloads the official deb and hands the user a `sudo apt install` command
  (`linux-package-install-command.ts`). Either would replace the
  fork build, so the guard turns the release updater off for the interactive Linux app. The server
  is unaffected: `orca-ide serve` from the deb runs on the plain-Node orcad runtime, which has no
  release updater at all (`updater.getStatus` -> `unsupported-headless-serve`,
  `updater-unavailable`, identical for the official and the fork deb, checked 2026-11-26). Since
  "Server hardening" below, an Electron-hosted serve keeps the release updater off too.
- Secrets: Electron safeStorage on Linux keeps its key in the Secret Service (gnome-keyring,
  KWallet; item "Chromium Safe Storage", attribute `application=orca`), looked up by the application
  name; there is no code signature on Linux. The fork has
  the same name and app id, so switching official <-> fork keeps everything readable, both ways.
  Without a keyring Chromium falls back to `basic_text` (built-in key); Orca warns in Settings, and
  secrets sealed earlier with a keyring stay unreadable until the keyring is back.
- Data: same `~/.config/orca` and `~/.orca` as the official app.
- `/usr/bin/orca-ide` is the CLI shim; the window is `/opt/Orca/orca-ide` (the desktop entry's Exec).
- AppImage: electron-builder's AppRun adds `--no-sandbox` when unprivileged user namespaces are
  blocked (Ubuntu 24.04 AppArmor), so there it runs without the Chromium sandbox; the deb keeps it
  (setuid `chrome-sandbox`). Needs the host's GTK/NSS libraries and FUSE (static runtime, no
  libfuse2). The deb is the recommended install on Debian/Ubuntu.
- Smoke (2026-11-26, build `1.4.278+overhedge.30.gbce58c734d`, Ubuntu 24.04 container, Xvfb,
  unlocked gnome-keyring): deb and AppImage start and render the window; `updater.getStatus` reports
  `interactive` / `updater-unavailable` / `idle` and no feed request, where the official deb logs
  `[autoUpdater] Checking for update`; the deb created the keyring item above; `orca-ide plugin
  install ferbiy/orca-clickup-tasks@<sha> --json` returns `approval_required` with the access list
  (the official deb rejects the manifest: `chat:send` is fork-only). In the container the AppImage
  fell back to `basic_text` (Orca could not identify the desktop); on such a desktop start it with
  `--password-store=gnome-libsecret`. Install guide:
  [docs/overhedge/install/linux-desktop.md](docs/overhedge/install/linux-desktop.md).

## Download a build

Install guides (English and Ukrainian), with checksum check, update, rollback and
troubleshooting: [docs/overhedge/install/README.md](docs/overhedge/install/README.md) (macOS,
Linux desktop, server, ClickUp plugin).

Released builds: <https://github.com/ferbiy/orca-overhedge/releases/latest> (server deb, macOS zip,
Linux desktop AppImage when built, `SHA256SUMS`). Check them with
`sha256sum -c SHA256SUMS --ignore-missing` (macOS: `shasum -a 256 -c SHA256SUMS --ignore-missing`).
The release number is the deb's build number; the mac zip's file name carries its own workflow's
counter, but every file of a release is built from the same commit. Releases never carry updater
metadata (`latest*.yml`), and Orca's updater reads only stablyai/orca.

A CI run's artifact (builds that were not released):

```bash
gh run download <run-id> -R ferbiy/orca-overhedge -D ~/orca-debs/
# -> ~/orca-debs/orca-ide_1.4.324+overhedge.N.g<sha>_amd64/orca-ide_..._amd64.deb (+ .sha256)
scp ~/orca-debs/orca-ide_*overhedge*/orca-ide_*_amd64.deb orca-ide-ts:/tmp/
```

## Server hardening (branch `overhedge/server-hardening`)

Three fixes for fork servers (founder decision 2026-12-21).

**No official server updates, whatever the install.** Upstream has two remote updaters a paired
client can drive ("Update remote Orca servers", `updater.check/download/install` over RPC), and
both only fetch official releases from stablyai/orca:

- orcad (the plain-Node server a package's `orca serve` runs): `orcad-command-startup.ts` now calls
  `refuseOfficialOrcadUpdates` (`orcad/updates/overhedge-package-orcad-updates.ts`), which never
  loads upstream's updater and marks the server "updater unavailable, manual only" for every install
  kind (package template, Node or Bun server tarball, activated slot). Before, only the package
  template was refused; a server tarball or an activated slot got upstream's updater
  (`overhedge-package-orcad-updates.test.ts` fails without the change: a Node tarball comes back
  configured). A desktop-managed slot (SSH or WSL) has no updater of its own; its desktop redeploys
  the build it ships, which for a fork desktop is the fork's.
- Electron-hosted `orca serve` (the fallback when no orcad runs, e.g. an AppImage serve): the
  release-updater guard (`overhedge-release-updates.ts`) used to leave Linux serve on upstream
  behavior, so a supervised AppImage serve reported automatic updates and would install the official
  AppImage when a client asked. Every fork build now keeps the release updater off, serve included;
  the remote snapshot reads `updater-unavailable` and `updater.check` refuses with
  `remote_update_manual_required`.
- Not a path to official builds: the desktop's pinned remote target (`remote-server-release-policy`)
  only names a version for the server's own updater, which refuses; SSH-managed installs upload the
  desktop's bundled orcad (`orcad-install-artifacts.ts`) and fetch only Node from nodejs.org; the
  manual-update hint says "use the package manager", and the fork deb adds no apt source. The fork's
  own update path (`src/main/overhedge-self-update/`, branch `overhedge/fork-self-update`) is
  separate and unaffected.

**Pairing offer out of the journal.** Upstream hides the readiness pairing offer (the `Pairing URL`,
web client URL, QR and the JSON `pairing` field) only for `orca serve --supervise` without a
terminal. A plain `orca serve` under systemd (orca-ide's unit, team-server's) wrote the device token
to the journal at every start. `shouldRedactServeStdout`
(`cli/runtime/serve/startup/overhedge-serve-pairing-redaction.ts`) now hides it whenever stdout is
not a terminal, except `--recipe-json` (its caller reads the pairing code from the pipe). The line
left in the log is upstream's, which names `orca pair` itself since 1.4.330. Interactive
`orca serve` in a terminal and `orca pair` still print the full link. The JSON readiness line keeps
every field but `pairing` (`available: false, reason: hidden`). Not changed: a desktop-managed SSH
or WSL orcad writes its readiness (with the offer) to its private readiness file, which the desktop
reads to pair. A unit that starts orcad or Electron `--serve` directly bypasses the CLI, so the
readiness publisher also hides the offer when its stdout is the journal stream systemd names in
`JOURNAL_STREAM` or a regular file (`nohup orcad > log`, `StandardOutput=append:`/`file:`), unless
the launch is desktop-managed (`ORCA_ORCAD_MANAGED_ACTIVATION_ROOT`, set by every SSH, WSL and
Windows slot launch, whose readiness file the desktop pairs from)
(`main/server/overhedge-journal-pairing.ts`; `overhedge-journal-pairing.test.ts` fails without it).
Still shown: a stdout that is a pipe (the `orca serve` CLI reads it and redacts itself; upstream's
CI and e2e harnesses pair from it), so `orcad | tee log` or `docker run` without `-t` still logs it.

**Browser sidecar "exited on its saved profile".** The sidecar is the installed Electron app
(`/opt/Orca/orca-ide --serve ... --user-data-dir=<data>/browser-sidecar-profile`). "did not become
ready: no runtime metadata" means Electron exited before it wrote its runtime metadata; upstream then
retries once on a temporary `/tmp/orcad-browser-*` profile. Upstream discarded the sidecar's output,
so the log never said why. Findings:

- orca-ide: no such line in the journal since install; the sidecar runs on the saved profile.
- Docker, build .82 deb, Ubuntu 24.04, non-root: fresh start, a `--supervise` start, two accounts
  started together (Xvfb :99 and :100) and a restart after `kill -9` of orcad (the sidecar exits with
  its owner) all keep the saved profile. With Docker's default seccomp the same two lines appear,
  and the temporary profile fails too: Chromium's zygote cannot enter its sandbox
  ("Failed to move to new namespace ... Operation not permitted"). So a host where the Chromium
  sandbox cannot start gives exactly this log; the profile is not the cause there.
- Fix: the start error names the exit code and the last stderr lines, e.g. `exited with code 133;
  stderr: ... Zygote process exited prematurely`. Upstream captures them itself since 1.4.320
  (#76632); `sanitizeSidecarStderr` (`orcad/browser-providers/electron/overhedge-sidecar-exit-detail.ts`)
  keeps the last four lines and masks them.
  URLs in those lines are cut to scheme and host, and runs of 24+ token characters are masked.
- Cause on team-server (found later by the workflow chat, read-only): Ubuntu 24.04's
  `kernel.apparmor_restrict_unprivileged_userns=1`. The kernel audit log shows
  `apparmor="AUDIT" operation="userns_create" ... profile="unconfined" comm="orca-ide"
  target="unprivileged_userns"` at each sidecar fallback (chrome-sandbox was root 4755; the units
  have no `NoNewPrivileges`). electron-builder bundles a matching profile in every deb
  (`/opt/Orca/resources/apparmor-profile`: `profile "orca-ide" "/opt/Orca/orca-ide"
  flags=(unconfined) { userns, include if exists <local/orca-ide> }`), but only its default
  postinst installs it, and Orca replaces that postinst with `after-install.sh`, so upstream's deb
  never installed it (upstream bug).
- AppArmor fix: `after-install.sh` copies the bundled profile to `/etc/apparmor.d/orca-ide` when
  `/etc/apparmor.d/abi/4.0` exists and `apparmor_parser --skip-kernel-load` accepts it, then loads it
  (`--replace --write-cache --skip-read-cache`) when AppArmor runs and this is not a chroot; nothing
  there can fail the install. `after-remove.sh` (remove/purge only, not an upgrade) unloads and
  deletes it. The profile is not a dpkg conffile, so Ubuntu 22.04 and Debian 12 (AppArmor 3, no
  `userns` rule) never get a file that apparmor.service would fail to parse at boot. An official deb
  installed over the fork keeps the loaded profile (its postrm for `upgrade` leaves it), which only
  helps it.
- Checked in Docker: the scripts exit 0 and are idempotent on Ubuntu 24.04, 22.04 and Debian 12, with
  and without the apparmor package (installed only on 24.04); `apparmor_parser -Q` accepts the
  profile on 24.04 and rejects it on 22.04 and Debian 12, where the guard skips it. A deb built with
  `electron-builder --prepackaged` from build .82 contains the profile and the new scripts; on Ubuntu
  24.04 `apt-get install` over .82, a reinstall and `apt-get remove` exit 0, install and then remove
  the profile. Unverified: a real kernel (containers cannot load profiles); to be checked on
  team-server after install (`aa-status`, no more `userns_create` audits, sidecar on its saved
  profile).

Upstream files touched: `orcad-command-startup.ts` (2 lines), `updater-scheduling.ts` (1, the fork's
existing slot), `cli/runtime/launch.ts` (3), `serve-orcad-launch.ts` (3), `serve-pairing-redaction.ts`
(1, the hidden-line text), `electron-sidecar-launch.ts` (3), `resources/linux/packaging/after-install.sh` (+22, one marked block) and `after-remove.sh` (+10, one marked block), `serve-readiness.ts` (4: the import, the call, and `'hidden'` in the reason union).

## Server facts (read-only inspection, 2026-11-19)

- The package installs to `/opt/Orca`; `/usr/bin/orca-ide` points to it. No apt repo is
  configured, so nothing updates it on its own. No official .deb is kept on the server.
- `orca-serve.service`: `ExecStart=/usr/bin/orca-ide serve --port 6768 --pairing-address
  100.121.247.8 --json` as `ubuntu`. Drop-in `keep-sessions.conf`: `KillMode=process`,
  `Restart=always`.
- Processes: the serve CLI (Electron as node, MainPID) starts **orcad**, a plain-Node runtime from
  `~/.config/orca/orcad-artifacts/linux-x64-glibc/<version>+<hash>/`. orcad starts the PTY
  daemon (`daemon-v55`). Agents (`claude …`) run in bash shells inside daemon PTYs. A
  1.4.218 daemon (`daemon-v37`, pid 2503) is still alive with its old shells.
- Data: `~/.config/orca` (2.3 GB): `agent-session-journal.db` (175 MB, plus -wal/-shm),
  `orchestration.db`, `orca-devices.json` (paired devices), `orca-e2ee-keypair.json`,
  `claude-profiles/`, `orcad-artifacts/`, `daemon/`. Also `~/.orca`.
- The server cannot update itself back to the official build. A deb install reports
  `manual-service-update-required`
  (`src/main/updater/lifecycle/updater-remote-status.ts:33-44`). The orcad runtime has no updater
  and throws `remote_update_manual_required` (`src/main/runtime/remote-server-updater.ts:14-35`).
  Headless serve downloads are refused too (`updater-install-support.ts` `deferHeadlessServeInstall`).

## What a restart does

- `systemctl restart orca-serve` stops the serve CLI. It forwards SIGTERM to orcad
  (`src/cli/runtime/serve-update-supervisor.ts`), and the new serve starts orcad from the new
  package's template. The new template gets a new slot, so **runtime, chat, agent-launch and
  account code take effect on restart**.
- The PTY daemons outlive orcad (`KillMode=process`; `orcad-daemon-retirement.ts`: "Daemons
  outlive orcad"). The new orcad re-adopts the running `daemon-v55`, so terminals and the agents
  in them keep running, **but on the old daemon code**. Daemon-side (PTY host) changes reach only
  a new daemon: after all its sessions end, or after the protocol version changes.
- Desktop and mobile clients drop the websocket for the few seconds of the restart and then
  reconnect. A structured-chat turn that is streaming during the restart may be interrupted
  (inferred, not tested).

## What changes between 1.4.323 and 1.4.324 (server and Mac)

- Daemon protocol stays 75 and the `orchestration.db` schema stays 58. Additive only: the table
  `agent_session_past_conversations` and two columns on `journal_rewind_checkpoints`
  (`folder_target`, `workspace_clock_ms`). A rollback to 1.4.323 keeps terminals and data. The Codex
  and OpenCode usage caches have a new version (8 and 9).
- Behavior to expect: GitHub tasks sent to bots, bot files shown in the chat, a violet glow on
  browser tabs an agent drives, spreadsheet paste in the Markdown editor, automatic updates for more
  agent CLIs, an "Orca Account" settings page, picking another account when a chat hit its limit.
- Memory and key bindings edited under a saved account are kept when the account folder is set up
  again (#82148).
- Bun AOT runtime: `stable.json` and `next.json` are unchanged (Linux 100). Our builds still do not
  bundle it.

## What changes between 1.4.322 and 1.4.323 (server and Mac)

- Daemon protocol stays 75 and the `orchestration.db` schema stays 58; one additive table
  (`replaced_client_pairings`). A rollback to 1.4.322 keeps terminals and data.
- `settings.json` entries get new names. Where that file is in use (upstream rolls it out in
  stages), 1.4.322 does not know the new names, so after a rollback the renamed preferences go back to
  their defaults. Copy `settings.json` before updating to be able to put it back.
- Behavior to expect: pinned bots, group chats and folders, badges for what needs you, Claude
  subagents and workflow phases that open from the chat, find in collapsed turns, line comments on
  large pull requests, the emulator pane's new menus, Appearance second in Settings.
- Bun AOT runtime: `stable.json` and `next.json` are unchanged (Linux 100); `v2/` has every platform
  at 100. Our builds still do not bundle it.

## What changes between 1.4.321 and 1.4.322 (server and Mac)

- Daemon protocol stays 75 and the `orchestration.db` schema stays 58; no new tables or columns. With
  the 1.4.321 section below, a rollback to 1.4.319 (build 102) keeps terminals and data.
- Behavior to expect: tabs dragged between windows, closed chats reopened, a choice of the chat's send
  key (Enter, Shift+Enter or Cmd/Ctrl+Enter; Alt+Enter adds a line), a header split button that picks
  right or down by the pane's shape, Muse Code chats, Jira as a workspace tracker, worker terminals
  named after their task, `orca worktree create --member`.
- A server updated from Settings checks its chats before it stops (#78223). Our `deploy.sh` restarts
  the service itself and does not go through that.

## What changes between 1.4.319 and 1.4.321 (server and Mac)

- Daemon protocol stays 75 and the `orchestration.db` schema stays 58; one additive column
  (`bot_conversation_acts_for.automation_id`). A rollback to 1.4.319 (build 95) keeps terminals and
  data.
- Behavior to expect: sidebar sections that can be hidden and resized, terminal panes dragged
  between tabs, usage-limited chats and terminals continued after a manual account switch,
  pinch-to-zoom in browser tabs, `/compact` in group chats, redesigned phone Home and Tasks,
  `orca bot chats close`, agent logos on worker rows. Fork features: unchanged; pinned chats and
  terminals are left alone by the new continue step.
- Bun AOT runtime: upstream turned it on for Linux (`platforms.linux` 100 in
  `config/bun-aot-policy/stable.json`, `next.json` and `v2/`; macOS and Windows 0, no kill switch).
  Our builds still do not bundle it. A Linux install is therefore enrolled but finds no binary: it
  asks GitHub for `v<our +overhedge version>/orca-runtime-linux-x64`, which does not exist, and
  keeps running on Electron/Node as before. Whether to bundle it is the founder's decision.

## What changes between 1.4.316 and 1.4.319 (server and Mac)

- Daemon protocol stays 75; `orchestration.db` schema stays 58 with no schema file changed in
  317-319. A rollback to 1.4.316 (build 91) keeps terminals and data.
- Behavior to expect: answer bots from the Items hover card and Items search, Checks for
  Bitbucket/Azure DevOps/Gitea, stopped WSL distros stay asleep, an easier chat history rail,
  redesigned phone chats (over the air), queued bot messages sent at quota reset, `orca telegram`
  and `orca lark` tools, agent CLI auto-updates on by default (desktop), bot picture previews,
  saved Claude accounts with a keyless custom API address use a direct connection. Fork features:
  unchanged.
- Bun AOT runtime: the official deb bundles `resources/runtime/bun-aot/orca-runtime` since 317;
  ours does not (founder decision 2026-12-22) while upstream's rollout
  (`config/bun-aot-policy/stable.json`, `next.json`) is 0%.

## What changes between 1.4.311 and 1.4.316 (server and Mac)

- Daemon protocol 74 -> 75 (1.4.314, #72741: new terminals move onto a fresh daemon and a detached
  `orca-terminal-host` v2 with Unix PTY pixel reporting). Terminals already running stay on
  `daemon-v74`; terminals started under 316 are lost on a rollback to 311 or older.
- `orchestration.db` schema stays 58. Additive only: the chat journal's `journal_items` gains
  `launch_account_json`, bots gain a Slack intents table, session search runs one repair pass
  (read in the code; 311 opening them not tested).
- Behavior to expect: App rail and Activity Center (opt-in for existing users), `/usage` in Claude
  chats, plugin marketplace view, cross-machine folder workspaces, grouped Settings, per-terminal
  automatic account switching (opt-in), faster workspaces (copy-on-write clones on Mac, Btrfs, XFS),
  background compaction (Settings > Chat), bot folders, video notes, Send all while the agent works,
  terminal link previews, inline confirmations, an experimental Threads view. Fork features:
  unchanged.

## What changes between 1.4.309 and 1.4.311 (server and Mac)

1.4.301, 1.4.305 and 1.4.309 were never released by the fork; the server goes from 1.4.295 to
1.4.311, so read this section together with the next two.

- Daemon protocol stays 74.
- `orchestration.db` schema 56 -> 58 (v58 adds `dispatch_contexts.creator_answer_delivery_id`;
  `orchestration-schema-version-skew.ts` tolerates the column missing). Build 69 (1.4.295) opens a
  newer database as is: its migration returns when `user_version` is at or above its own (read in
  the code, not tested).
- Behavior to expect: multiple windows and drag-out windows (desktop only), the agent CLI update
  notice moves to the status bar, Telegram connector, Settings > AI Provider Accounts as one list,
  Codex and OpenCode/Devin chats switch to the next saved account at a usage limit (opt-in), the
  usage-limit card shows Auto-switch as a compact switch, Claude's Artifact tool is a chat setting
  (off by default), a Cleanup tab in Resources. On a deb serve the "update this server" action stays
  unavailable (manual service update). Fork features: unchanged.

## What changes between 1.4.305 and 1.4.309 (server and Mac)

1.4.305 itself was never released by the fork; the server goes from 1.4.295 to 1.4.309, so read
this section together with the next one.

- Daemon protocol stays 74 (no new daemon; but from 1.4.295 it is 72 -> 74, see below).
- `orchestration.db` stays at schema 56. 309 adds one column, `bot_request_outcomes.ended_at`,
  through the startup `hasColumn` check (no version bump), plus new indexes created at runtime
  (`ensure-runtime-schema-indexes.ts`). Older builds ignore the column and index (inferred from
  the code, not tested). Profile state and the chat journal formats are unchanged.
- Behavior to expect in 306-309: Codex and OpenCode model lists refresh within minutes (306); MCP
  Apps inside Claude and Codex chats, a Linux system tray and dock badge, `/plan <prompt>`,
  today's spend for API-key logins, a one-dialog disk cleanup, answering paired-computer asks
  above the composer, a cleaner phone chat (307, 308); code navigation and an optional Vim mode
  in the editor, JSON schema checks, a Feishu / Lark connector, proxy support for update checks
  and connectors, usage from another machine on remote workspaces, agent CLI updates in one pill,
  a bigger phone chat (309). In terminal-backed Claude chats `/usage`, `/status`, `/config` and
  `/help` now switch to Terminal (#65127). Fork features: unchanged.

## What changes between 1.4.295 and 1.4.305 (server and Mac)

- Daemon protocol 72 -> 74 (v73 OMP background-job tracking, #59662; v74 bounds unendable
  detached relay work). New terminals start in a `daemon-v74`; the running daemon is kept as a
  legacy daemon. A rollback to 1.4.295 does not attach `daemon-v74`: terminals started under 305
  are lost on rollback.
- `orchestration.db` 55 -> 56 (#63094): one added column,
  `worker_terminal_resources.process_boot_id`, so a worker terminal from before a reboot reads as
  exited. 1.4.295 opens a newer stamp as is (`resolveOrchestrationMigrationStartVersion` starts at
  the stored version) and ignores the column; upstream binds the stamp to `process_incarnation` so a
  v55 build rewriting it leaves no stale stamp. Profile state stays at 3, the chat journal at 4/2.
  Rollback to 1.4.295 keeps the data readable (inferred from the code, not tested).
- Behavior to expect in 302-305: switch the agent in the middle of a chat (Claude, Codex,
  Antigravity...); automatic account switching (opt-in) now also moves Claude, Codex and
  Antigravity terminals and workers that hit a usage limit; bot side chats that close after 7 quiet
  days (open tabs never), a model and effort per bot, `orca bot set`; a default host for new
  worktrees; Settings > Agents shows saved-chat history size; predictive local echo for remote
  terminals (off by default); notes on video frames; GitLab merge requests on the phone; a C:\
  project that runs its agents in WSL; lighter startup (lazy Settings, dialogs and highlighter,
  per-user Node compile cache). Fork features: unchanged.
- Behavior to expect in 296-301: a left side panel whose controls show on hover, Pi chats that survive
  restarts, Skills over MCP in the Claude `/` menu, bots linked to projects (296); automatic
  account switching that also continues chats after a limit resets and offers switch-or-wait,
  browser extension/history/cookie import, background uploads to paired hosts (297); a tidier agent
  picker and file explorer search (298); usage gauges and inline rename on saved account cards,
  floating workspaces with full tabs and splits, Cmd+F in the file explorer (299); one-step
  browser import, a reworked Workspace Cleanup, workers that keep the saved permission setting
  (300); bots reopen the chat you left (301). Automatic account switching stays host-wide; pinned
  chats keep their pin.
- Fork features: unchanged.

## What changes between 1.4.291 and 1.4.295 (server and Mac)

- Daemon protocol 68 -> 72 (v69: detached Rust PTY host and live daemon handover, #57651; v70-72:
  relay state for pooled ACP servers and Pi dialogs). New terminals start in a `daemon-v72`; the
  running daemon is kept as a legacy daemon. A rollback to 1.4.291 does not attach `daemon-v72`:
  terminals started under 295 are lost on rollback.
- No schema version change: `orchestration.db` stays at 55, profile state at 3, the chat journal
  at 4/2. Rollback to 1.4.291 keeps the data readable (inferred from the unchanged versions).
- Behavior to expect: multi-repo projects and one Source Control view across them, rounded tabs
  and workspace panels, a collapsible app rail, image notes in chat, fork and rewind for any agent
  (292); faster worktree removal (293); pausable saved accounts for automatic switching (294);
  isolated Antigravity chats, Claude usage resets from the status bar, faster cold starts (295).
  Automatic account switching is Beta and opt-in; pinned chats keep their pin.
- Fork features: unchanged.

## What changes between 1.4.287 and 1.4.291 (server and Mac)

- Daemon protocol 67 -> 68 (provider relay flow control). New terminals start in a `daemon-v68`;
  the running `daemon-v67` is kept as a legacy daemon. A rollback to 1.4.287 does not attach
  `daemon-v68`: terminals started under 291 are lost on rollback.
- `orchestration.db` schema 52 -> 55 (paired-server access switches, #57091; the old allowance
  tables stay for older builds). The one-time migration carries per-bot "Always" grants into
  per-server switches, never our reserved ids (filter above). Rollback to 1.4.287 with a 55
  database: not verified.
- Headless chats on `orca serve` (POSIX) are routed through the daemon's provider relay and
  survive an `orca serve` / orcad restart (#56819). See "What a restart does" and the port-291
  notes for what was checked.
- Behavior to expect: Settings -> Messages from other computers (one switch per paired server for
  its agents to message bots here), paired computers and shared agents behind the team
  allow-list, opt-in automatic Claude account switching (#55258; pinned chats keep their pin),
  Copilot in native chat (290), an Activity inbox (288), and desktop-driven updates of paired
  remote servers (`remote-server-release-policy.ts`; not yet checked against our updater guard).
- Hidden in the fork in build 60 (291): Server -> Mac chat delivery and the hub relay; back on the
  fork's own grant table since (see above). New tables `overhedge_chat_grants` and
  `overhedge_hub_relay_cards` (`CREATE IF NOT EXISTS` at open, no `user_version` change); an older
  build ignores them.

## What changes between 1.4.285 and 1.4.287 (server and Mac)

- Daemon protocol 66 -> 67 (idle-fenced terminal termination). New terminals start in a
  `daemon-v67`; the running `daemon-v66` is kept as a legacy daemon, so terminals stay over the
  upgrade. A rollback to 1.4.285 does not attach `daemon-v67`: terminals started under 287 are
  lost on rollback.
- `orchestration.db` schema unchanged (52). The chat store keeps `user_version` 2 and adds a
  `wire_blob` column with zstd-compressed previews of large tool outputs, backfilled in small
  background slices (#54037); older builds fall back to the full output for those rows. The
  profile store gains an additive index. Nothing to undo on rollback.
- Behavior to expect: native chats no longer spin after an update (#54542), the worktree sidebar
  scrollbar stays visible, a PTYs tab folded per workspace, `orca agent send`/`agent wait` (see
  "Overlap with upstream"), Settings → Agents has one default-agent selector, and Off/Check/Install
  update modes (the fork's desktop apps still never install an official release; `orca serve`
  unchanged). The opt-in Rust terminal host stays opt-in on Linux (#54444).

## What changes between 1.4.282 and 1.4.285 (server and Mac)

- Daemon protocol 64 -> 66 (`TOOL_RELAY_FRONT_PROTOCOL_VERSION` 65: bot chats keep their tools
  across a restart, #51086). New terminals start in a `daemon-v66`; the running `daemon-v64` is
  kept as a legacy daemon, so terminals stay over the upgrade. A rollback to 1.4.282 does not
  attach `daemon-v66`: terminals started under 285 are lost on rollback. Upstream's updater now
  refuses to move an install to an older daemon protocol (#53115); that is the release updater
  only, not `apt-get`/`deploy.sh`.
- `orchestration.db` schema unchanged (52). The chat store now writes finished tool outputs
  compressed (#52722); 1.4.282 already reads that format (`journal-stored-output.ts`). Model
  catalog rows are zstd-compressed (#52684), a cache. Deleting a workspace now deletes its Orca
  chats (#51700).
- Behavior to expect: MCP servers added in Orca for every agent (#48972), the native Rust file
  watcher on by default (`orca-sidecar`), visited chats kept loaded, usage-limit notices in one
  dock card above the composer (our "Move this chat to" sits in it), one status-bar pill for
  resumes and updates, lower desktop memory. Upstream's "keep chats alive through orcad restarts"
  (#52854) was reverted before 1.4.285 shipped.

## What changes between 1.4.280 and 1.4.282 (server and Mac)

- Daemon protocol 63 -> 64 (v64 guarantees the relay keep and batched-ack capabilities). New
  terminals start in a `daemon-v64`; the running `daemon-v63` is kept as a legacy daemon, so
  terminals stay over the upgrade. A rollback to 1.4.280 does not attach `daemon-v64`: terminals
  started under 282 are lost on rollback.
- Claude chats keep running while Orca restarts (#47819, macOS and Linux): a deploy restart no
  longer ends a native Claude chat's agent; the new orcad picks it up over the relay. After a
  restart, `/rc status` may not know about Remote Control turned on before it (see the 280 -> 282
  port notes). Other chats and terminals resume more reliably across updates (#51160, #51246).
- `orchestration.db` schema unchanged (52); no chat-store schema change (records gain an optional
  `launchedAccount.accountId` for agy chats, which 1.4.280 ignores).
- Behavior to expect: an Activity inbox (experimental), Claude's automatic compaction shown in
  chat history, `/mcp` before the first message, Tasks page on the new rail layout, a native
  Windows Arm64 build; Antigravity account switching moves agy chats at their next message.

## What changes between 1.4.278 and 1.4.280 (server and Mac)

- Daemon protocol 62 -> 63 (#47229: a provider relay so a chat agent could outlive the app;
  groundwork, nothing uses it yet). New terminals start in a `daemon-v63`; the running `daemon-v62`
  is kept as a legacy daemon, so terminals stay over the upgrade. A rollback to 1.4.278 does not
  attach `daemon-v63`: terminals started under 280 are lost on rollback.
- `orchestration.db` schema 51 -> 52 (v52: nullable `progress_note`, `progress_updated_at` on
  `dispatch_contexts`). Additive; 1.4.278's migrate returns early on a newer `user_version`.
- Behavior to expect: `worker-start --retry-of` keeps the retried worker's agent, model and effort
  (#50091); Antigravity (`agy`) is no longer used for the usage meter, avatars or commit messages;
  agent questions show in the prompt band of the Chat UI.

## What changes between 1.4.273 and 1.4.278 (server and Mac)

- Daemon protocol unchanged (62): running terminals are re-adopted and survive a rollback to 273.
- `orchestration.db` schema unchanged (51). Chat store: no schema change; stored rows of bot
  connector replies gain optional fields (`agent-journal-bot-message-fields.ts`) that 1.4.273
  ignores. 278 and 273 are different versions for the old-journal retirement, as 273 vs 266 were;
  that only matters for a rollback to 1.4.251.
- Behavior to expect: a host-wide Claude account switch now restarts idle unpinned native chats on
  the new account (#45478); pinned chats stay on their pin. Gemini CLI is removed upstream
  (Antigravity chats run on agy). MCP servers for agents exist behind a switch, off by default.

## What changes between 1.4.266 and 1.4.273 (server and Mac)

- Daemon protocol 61 -> 62. New terminals start in a `daemon-v62`; running `daemon-v61` (and
  older) are kept as legacy adapters, so terminals stay. A rollback to 1.4.266 does not attach
  `daemon-v62`: terminals started under 273 are lost on rollback.
- `orchestration.db` schema 48 -> 51 (v49 indexes, v50 nullable columns + `peer_questions_out`,
  v51 `chat_lineage`). Additive; 1.4.266's migrate returns early on a newer `user_version`.
- Chat store `agent-session-domain.db`: schema version unchanged (2); new expression indexes
  (`journal-submission-window-indexes.ts`, "older builds never name these indexes"), stored rows
  gain optional fields that 1.4.266's zod schemas strip. 273 counts as later than the 266 copy, so
  it may retire the old `agent-session-journal.db`; that matters only for a rollback to 1.4.251.
- Session-search cache: a one-time reread (no schema bump); harmless on rollback.

## What changed between 1.4.251 and 1.4.266 on the server

- Daemon protocol 55 -> 61. The 266 runtime starts a `daemon-v61` for new terminals and keeps
  older daemons (the running `daemon-v55`, `daemon-v37`) as legacy adapters
  (`src/main/daemon/providers/routing/daemon-legacy-adapters.ts`), so running terminals stay.
- Native chats move to a SQLite store, `agent-session-domain.db` (#39256). The first 266 launch
  copies every chat from `agent-session-journal.db`, which 266 opens read-only and never writes.
  The old journal is deleted only by a version later than the one that copied it (1.4.266 and
  1.4.266+overhedge.N compare equal, so neither deletes it).
- `orchestration.db` schema 46 -> 48 (additive columns, indexes, triggers); 1.4.251 accepts a
  newer schema without refusing.
- Some JSON caches (last status, GitHub cache, model catalog, mobile notification dismissals) are
  converted to SQLite and their JSON removed.

## Rollout (run manually; nothing here has been executed)

The step-by-step plan, hashes and checks live in `decisions/rollout-and-test-plan.md` (outside
this repo). In short:

```bash
ssh orca-ide-ts
sudo systemctl stop orca-serve                      # graceful stop: dbs quiescent, layouts flushed
ts=$(date +%Y%m%d-%H%M%S)
tar -C ~/.config -czf ~/orca-debs/orca-config-$ts.tgz \
  --exclude='orca/orcad-artifacts' --exclude='orca/Cache' --exclude='orca/Code Cache' --exclude='*.sock' orca
tar -C ~ -czf ~/orca-debs/dot-orca-$ts.tgz .orca
sudo apt-get install -y ~/overhedge-build/artifacts/orca-ide_1.4.324+overhedge.N.g<sha>_amd64.deb
sudo systemctl start orca-serve
dpkg-query -W orca-ide
journalctl -u orca-serve -n 100 --no-pager
```

## Rollback

- To the official 1.4.324 (same data format, nothing to undo): `deploy.sh` fetches
  `orca-ide_1.4.324_amd64.deb` from the release into `artifacts/`; install it with
  `sudo apt-get install -y --allow-downgrades <deb>` between `systemctl stop` and `start`. Pins
  (`claude-profiles/`) are ignored by the official build.
- To 1.4.323, the installed fork build 112 or the official `orca-ide_1.4.323_amd64.deb`: possible,
  nothing to undo (see "What changes between 1.4.323 and 1.4.324": additive only).
- To 1.4.322, its fork build or the official `orca-ide_1.4.322_amd64.deb`: possible;
  only `settings.json` names differ (see "What changes between 1.4.322 and 1.4.323").
- To 1.4.319, `artifacts/orca-ide_1.4.319+overhedge.102.g51b6e2e300_amd64.deb` (build 102), or the
  official `orca-ide_1.4.319_amd64.deb`: possible, nothing to undo (see "What changes between
  1.4.319 and 1.4.321": same daemon protocol and schema version, one additive column).
- To 1.4.316, `artifacts/orca-ide_1.4.316+overhedge.91.gbc1b6b91c1_amd64.deb` (build 91), or the
  official `orca-ide_1.4.316_amd64.deb`: possible, nothing to undo (see "What changes between
  1.4.316 and 1.4.319": same daemon protocol and schema).
- To 1.4.311, the previous release `v1.4.311-overhedge.78` (or the official
  `orca-ide_1.4.311_amd64.deb`): possible (see "What changes between 1.4.311 and 1.4.316": additive
  columns and tables only; terminals started under 316 in `daemon-v75` are lost).
- To 1.4.295, `artifacts/orca-ide_1.4.295+overhedge.69.g352a7f7215_amd64.deb` (or
  build 66, `...overhedge.66.g2432e10e63...`), or the official `artifacts/orca-ide_1.4.295_amd64.deb`:
  possible (see "What changes between 1.4.309 and 1.4.311", "... 1.4.305 and 1.4.309" and
  "... 1.4.295 and 1.4.305": `orchestration.db` v56 and v58 only add columns that 1.4.295 opens
  without migrating (its migration returns early for a newer `user_version`), and 309 adds one
  more column without a version change; terminals started under 309 or 311 in `daemon-v74` are
  lost).
- To 1.4.291, `artifacts/orca-ide_1.4.291+overhedge.62.g06a98cd117_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.291_amd64.deb`: possible (see the 291 -> 295 notes: no schema
  version change; terminals started under 295 or 305 in `daemon-v72`/`daemon-v74` are lost;
  `orchestration.db` v56 read by 291 not verified).
- To 1.4.287, `artifacts/orca-ide_1.4.287+overhedge.58.ga92cf728df_amd64.deb`, or the official
  `artifacts/orca-ide_1.4.287_amd64.deb`: see the 287 -> 291 notes (orchestration schema 55 read
  by 287 not verified; terminals started under 291 or 295 are lost).
- To 1.4.285, `artifacts/orca-ide_1.4.285+overhedge.56.g2258d2b17d_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.285_amd64.deb`: possible (see the 285 -> 287 notes: no schema
  bump, the chat store's new `wire_blob` column is ignored by 285, which reads the full output
  instead; terminals started under 287 in `daemon-v67` are lost).
- To 1.4.282, `artifacts/orca-ide_1.4.282+overhedge.42.gf0899ac23e_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.282_amd64.deb`: possible (see the 282 -> 285 notes: no schema
  change, compressed tool outputs are readable by 282; terminals started under 285 or 287 in
  `daemon-v66`/`daemon-v67` are lost).
- To 1.4.280, `artifacts/orca-ide_1.4.280+overhedge.35.g87163f40ec_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.280_amd64.deb`: possible (see the 280 -> 282 notes: no schema
  change; terminals started under 282 or 285 in `daemon-v64`/`daemon-v66` are lost; a Claude chat whose agent ran in
  that daemon's relay starts a new agent on its next message, inferred, not tested).
- To 1.4.278, `artifacts/orca-ide_1.4.278+overhedge.28.g7cc005ec10_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.278_amd64.deb`: possible (see the 278 -> 280 notes: additive
  schema; terminals started under 280, 282 or 285 in `daemon-v63`/`daemon-v64`/`daemon-v66` are lost).
- To 1.4.273, `artifacts/orca-ide_1.4.273+overhedge.18.ge5c6fe334d_amd64.deb`, or the
  official `artifacts/orca-ide_1.4.273_amd64.deb`: as for 1.4.278 (the 273 -> 278 step changed no
  data format); terminals started under 280, 282 or 285 are lost.
- To 1.4.266, `old/orca-ide_1.4.266+overhedge.14.g327df9075c_amd64.deb`, or the
  official `old/orca-ide_1.4.266_amd64.deb`: possible (see the 266 -> 273 notes: additive schemas;
  terminals started under 273 in `daemon-v62` are lost).
- To the official 1.4.251 (what runs today): possible, with caveats. Stop serve gracefully first,
  and do not run anything newer than 1.4.266 before (it would delete the old chat journal).
  1.4.251 reads `agent-session-journal.db` as it was at the upgrade: chats and turns created under
  266 are not shown (they stay in `agent-session-domain.db` and come back on a later upgrade, a chat
  continued on both sides showing as two). Terminals started under 266 live in `daemon-v61`, which
  1.4.251 does not attach; stop it before starting 251. Restoring the pre-upgrade tarball is not
  needed, and would drop anything written since.
