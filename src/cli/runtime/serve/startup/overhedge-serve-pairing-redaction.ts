// Overhedge: upstream hides the pairing offer only for `orca serve --supervise`; a plain
// `orca serve` under systemd still wrote its device token to the journal. Every serve whose stdout
// is not a terminal hides it now. Recipe JSON stays: its caller reads the pairing code from the pipe.
export function shouldRedactServeStdout(
  recipeJson: boolean,
  stdoutIsTty: boolean = process.stdout.isTTY === true
): boolean {
  return !recipeJson && !stdoutIsTty
}
