/** Text with `commands` in backticks, which never break across lines. */
export function Prose({ text }: { text: string }) {
  return text.split('`').map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part))
}

/**
 * Chinese has no spaces to break at, so a heading marks its phrases with "|"
 * and wraps only between them.
 */
export function Phrases({ text }: { text: string }) {
  return text.split('|').map((phrase) => (
    <span className="phrase" key={phrase}>
      {phrase}
    </span>
  ))
}
