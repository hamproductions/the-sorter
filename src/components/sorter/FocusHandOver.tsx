import { useEffect, useLayoutEffect, useRef, type ComponentProps } from 'react';
import { Heading } from '../ui/heading';

let isWaiting = false;

/**
 * Goes into the block with the cards. The last choice removes that block, and with it the button
 * somebody has just pressed with the keyboard. The heading of the finished ranking then takes over.
 */
export function LeavingFocus() {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const area = ref.current?.parentElement;
    return () => {
      const active = document.activeElement;
      isWaiting = !!area?.contains(active) && !!active?.matches(':focus-visible');
    };
  }, []);

  return <span ref={ref} hidden />;
}

export function ResultsHeading(props: ComponentProps<typeof Heading>) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (isWaiting && document.activeElement === document.body) ref.current?.focus();
    isWaiting = false;
  }, []);

  return <Heading ref={ref} tabIndex={-1} fontSize="2xl" fontWeight="bold" {...props} />;
}
