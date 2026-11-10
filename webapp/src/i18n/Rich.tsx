import { Fragment } from 'react';
import { Code } from '@chakra-ui/react';

/** Renders a message with **bold** and `code` parts. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) =>
        part.startsWith('**') ? (
          <b key={i}>{part.slice(2, -2)}</b>
        ) : part.startsWith('`') ? (
          <Code key={i} size="sm">
            {part.slice(1, -1)}
          </Code>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
