// overhedge: the composer's `/` autocomplete with argument values of Orca's own commands
// (`/orca-account <account>`) tried first; otherwise exactly upstream's derivation.
import {
  deriveComposerAutocomplete,
  type ComposerAutocomplete
} from './native-chat-composer-autocomplete'
import { deriveOrcaSlashArgumentAutocomplete } from './orca-command-arguments'

export function deriveComposerAutocompleteWithOrcaArguments(
  ...args: Parameters<typeof deriveComposerAutocomplete>
): ComposerAutocomplete {
  const [draft, caret, commands, , , , dismissedTriggerKey = null] = args
  return (
    deriveOrcaSlashArgumentAutocomplete(draft.slice(0, caret), commands, dismissedTriggerKey) ??
    deriveComposerAutocomplete(...args)
  )
}
