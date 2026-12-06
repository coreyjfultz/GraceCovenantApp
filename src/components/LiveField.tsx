import { useEffect, useRef, useState, type ComponentProps } from 'react';

import { Field } from './ui';

/** A text field that saves what is typed after a short pause (and when it loses focus), like the Workshop's. */
export function LiveField({ value, onCommit, onBlur, ...props }: Omit<ComponentProps<typeof Field>, 'value' | 'onChangeText'> & { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  // Changed elsewhere (another device, a chip): show it, unless something typed is waiting to save.
  useEffect(() => {
    if (pending.current === null) setText(value);
  }, [value]);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current === null) return;
    const v = pending.current;
    pending.current = null;
    commit.current(v);
  };
  useEffect(() => flush, []);
  return (
    <Field
      {...props}
      value={text}
      onChangeText={(t) => {
        setText(t);
        pending.current = t;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 600);
      }}
      onBlur={(e) => {
        flush();
        onBlur?.(e);
      }}
    />
  );
}

/** A full-height sheet with a title and a close button. */
