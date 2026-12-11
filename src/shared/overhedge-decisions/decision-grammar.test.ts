import { describe, expect, it } from 'vitest'
import { parseDecisions, readDecisionOptions } from './decision-grammar'

const TWO = [
  'I finished the migration script.',
  '',
  '> [!DECISION]',
  '> Drop the old users_old table now, or keep it 30 days?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  '> [!decision]',
  '> Switch production to the new sign-in provider tonight?',
  '> 1. Tonight',
  '> 2. Monday',
  '',
  'Meanwhile I will update the docs.'
].join('\n')

describe('parseDecisions', () => {
  it('reads each block in order, with its question, options and first line', () => {
    expect(parseDecisions(TWO)).toEqual([
      {
        number: 1,
        line: 3,
        question: 'Drop the old users_old table now, or keep it 30 days?',
        options: ['Drop now', 'Keep 30 days']
      },
      {
        number: 2,
        line: 8,
        question: 'Switch production to the new sign-in provider tonight?',
        options: ['Tonight', 'Monday']
      }
    ])
  })

  it('allows a decision with no options, and a question over several lines', () => {
    expect(parseDecisions('> [!DECISION]\n> What should the new\n> service be called?')).toEqual([
      { number: 1, line: 1, question: 'What should the new service be called?', options: [] }
    ])
  })

  it('takes the question from a separate paragraph after the marker', () => {
    expect(parseDecisions('> [!DECISION]\n>\n> Ship it?\n> - Yes')[0]?.question).toBe('Ship it?')
  })

  it('keeps inline markdown out of the plain question and options', () => {
    expect(parseDecisions('> [!DECISION]\n> Drop `users_old`?\n> - **Drop** now')[0]).toMatchObject(
      {
        question: 'Drop users_old?',
        options: ['Drop now']
      }
    )
  })

  it('leaves malformed blocks as plain quotes', () => {
    const malformed = [
      // No question.
      '> [!DECISION]\n> - Yes\n> - No',
      // Marker shares its line.
      '> [!DECISION] Ship it?\n> - Yes',
      // Something after the options.
      '> [!DECISION]\n> Ship it?\n> - Yes\n>\n> And this?',
      // A nested list.
      '> [!DECISION]\n> Ship it?\n> - Yes\n>   - really',
      // A plain quote and other alerts.
      '> Ship it?\n> - Yes',
      '> [!NOTE]\n> Ship it?',
      // Not top level: inside a list or a code block.
      '- > [!DECISION]\n  > Ship it?',
      '```\n> [!DECISION]\n> Ship it?\n```'
    ]
    for (const markdown of malformed) {
      expect(parseDecisions(markdown), markdown).toEqual([])
    }
  })

  it('refuses more than eight options', () => {
    const options = Array.from({ length: 9 }, (_, index) => `> - Option ${index + 1}`)
    expect(parseDecisions(['> [!DECISION]', '> Pick one?', ...options].join('\n'))).toEqual([])
  })

  it('numbers only real decisions', () => {
    const markdown = ['> [!DECISION]\n> - No question', '', '> [!DECISION]\n> Real?\n> - Yes'].join(
      '\n'
    )
    expect(
      parseDecisions(markdown).map((decision) => [decision.number, decision.question])
    ).toEqual([[1, 'Real?']])
  })

  it('finds nothing in text without the marker', () => {
    expect(parseDecisions('Should I go on? Yes or no?')).toEqual([])
  })
})

describe('readDecisionOptions', () => {
  it('reads the JSON list and drops anything else', () => {
    expect(readDecisionOptions('["a","b"]')).toEqual(['a', 'b'])
    expect(readDecisionOptions('[1,"b"]')).toEqual(['b'])
    expect(readDecisionOptions('nope')).toEqual([])
    expect(readDecisionOptions(undefined)).toEqual([])
  })
})
