import { CopyButton } from '@/components/copy-button'

/** A command that may wrap, but not inside a flag. */
export function CommandText({ value }: { value: string }) {
  return value.split(/(--[a-z-]+)/).map((part, index) =>
    part.startsWith('--') ? (
      <span className="flag" key={index}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

/** One command with its copy button. */
export function Command({ value }: { value: string }) {
  return (
    <div className="command">
      <code>
        <CommandText value={value} />
      </code>
      <CopyButton value={value} />
    </div>
  )
}

function sessionLine(line: string): React.ReactNode {
  if (line.startsWith('$ ')) {
    return (
      <span className="t-cmd">
        <span className="t-prompt">$ </span>
        {line.slice(2)}
      </span>
    )
  }
  if (line.startsWith('✓')) return <span className="t-ok">{line}</span>
  if (line.startsWith('error:')) return <span className="t-err">{line}</span>
  return line
}

/** A terminal session as `iimod` printed it. */
export function Terminal({ session, label }: { session: string; label: string }) {
  return (
    <pre className="code code--term" role="group" aria-label={label}>
      <code>
        {session.split('\n').map((line, index) => (
          <span className="line" key={index}>
            {sessionLine(line)}
          </span>
        ))}
      </code>
    </pre>
  )
}

/** A QML file; lines between iimp markers are shown as added. */
export function QmlFile({ source, name, label }: { source: string; name: string; label: string }) {
  let inside = false
  return (
    <figure className="file" aria-label={label}>
      <div className="file__name">{name}</div>
      <pre className="code">
        <code>
          {source.split('\n').map((line, index) => {
            const opens = line.includes('// >>> iimp')
            const closes = line.includes('// <<< iimp')
            const added = inside || opens
            inside = (inside || opens) && !closes
            return (
              <span
                className={`line${added ? ' line--added' : ''}${opens || closes ? ' line--mark' : ''}`}
                key={index}
              >
                {line || ' '}
              </span>
            )
          })}
        </code>
      </pre>
    </figure>
  )
}
